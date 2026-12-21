from __future__ import annotations

import math
from functools import cmp_to_key

from app.core.config import settings
from app.core.errors import CycleDetectedError, InvalidGraphError
from app.engine.dag import validate_dag
from app.schemas.exposure import (
    ExplanationDriverModel,
    NodeExplanationModel,
    NodeExposureResultModel,
    ParentContributionModel,
)
from app.schemas.graph import (
    AggregatorMode,
    DependencyEdgeModel,
    ExposureMode,
    MetroGraphModel,
    MetroNodeModel,
    NodeConditionInput,
    NodeStateDistribution,
)


def clamp_unit(value: float, fallback: float = 0.0) -> float:
    """Clamp a value strictly to [0, 1], returning fallback if non-finite."""
    if not math.isfinite(value):
        return fallback
    if value < 0.0:
        return 0.0
    if value > 1.0:
        return 1.0
    return float(value)


def normalize_distribution(dist: NodeStateDistribution | dict[str, float]) -> dict[str, float]:
    if isinstance(dist, NodeStateDistribution):
        raw_n, raw_d, raw_f = dist.normal, dist.degraded, dist.failed
    else:
        raw_n = dist.get("normal", 0.0)
        raw_d = dist.get("degraded", 0.0)
        raw_f = dist.get("failed", 0.0)

    normal = raw_n if math.isfinite(raw_n) and raw_n > 0.0 else 0.0
    degraded = raw_d if math.isfinite(raw_d) and raw_d > 0.0 else 0.0
    failed = raw_f if math.isfinite(raw_f) and raw_f > 0.0 else 0.0
    total = normal + degraded + failed

    if total <= 0.0:
        return {"normal": 1.0, "degraded": 0.0, "failed": 0.0}
    return {
        "normal": normal / total,
        "degraded": degraded / total,
        "failed": failed / total,
    }


def derive_distribution_from_score(score: float) -> NodeStateDistribution:
    """Exact mirror of frontend score-to-discrete-distribution mapping."""
    s = clamp_unit(score)
    if s <= 0.1:
        return NodeStateDistribution(normal=0.90, degraded=0.08, failed=0.02)
    if s <= 0.25:
        degraded = 0.14 + s * 0.6
        failed = 0.03 + s * 0.1
        norm = normalize_distribution({"normal": 1.0 - degraded - failed, "degraded": degraded, "failed": failed})
        return NodeStateDistribution(**norm)
    if s <= 0.55:
        degraded = 0.42 + (s - 0.25) * 0.35
        failed = 0.08 + (s - 0.25) * 0.45
        norm = normalize_distribution({"normal": max(0.05, 1.0 - degraded - failed), "degraded": degraded, "failed": failed})
        return NodeStateDistribution(**norm)
    failed = min(0.82, 0.28 + (s - 0.55) * 1.1)
    degraded = min(0.45, 0.92 - failed)
    norm = normalize_distribution({"normal": max(0.02, 1.0 - degraded - failed), "degraded": degraded, "failed": failed})
    return NodeStateDistribution(**norm)


def compute_noisy_or(terms: list[float]) -> float:
    """Noisy-OR expression: 1 - prod_k (1 - term_k), clamped safely to [0, 1]."""
    if not terms:
        return 0.0
    survival = 1.0
    for raw in terms:
        survival *= 1.0 - clamp_unit(raw)
    return clamp_unit(1.0 - survival)


def aggregate_system_exposure(
    graph: MetroGraphModel,
    exposures: dict[str, float],
    aggregator: AggregatorMode,
) -> float:
    """Compute scalar system exposure S_k using the selected documented aggregator."""
    if not graph.nodes:
        return 0.0

    if aggregator == "peak_node":
        return max((clamp_unit(exposures.get(n.id, 0.0)) for n in graph.nodes), default=0.0)

    if aggregator == "top_level_ops":
        if settings.top_level_ops_node_id in exposures:
            return clamp_unit(exposures[settings.top_level_ops_node_id])
        fallback_node = sorted(graph.nodes, key=lambda n: (-n.layer, n.id))[0]
        return clamp_unit(exposures.get(fallback_node.id, 0.0))

    weighted_sum = 0.0
    weight_total = 0.0
    for node in graph.nodes:
        c = node.criticality_weight if math.isfinite(node.criticality_weight) and node.criticality_weight > 0 else 1.0
        weighted_sum += c * clamp_unit(exposures.get(node.id, 0.0))
        weight_total += c
    return clamp_unit(weighted_sum / weight_total) if weight_total > 0 else 0.0


def explain_node_exposure(
    node_map: dict[str, MetroNodeModel],
    result_node_id: str,
    local_score: float,
    incoming_exposure: float,
    combined_exposure: float,
    baseline_rank: int,
    nexus_rank: int,
    rank_shift: int,
    contributions: list[ParentContributionModel],
    mode: ExposureMode,
) -> NodeExplanationModel:
    node = node_map.get(result_node_id)
    node_label = node.label if node else result_node_id
    significant = [c for c in contributions if c.marginal_contribution >= 0.01]
    top_drivers = significant[:3]

    if rank_shift >= 2:
        headline = (
            f"Hidden elevated exposure: rose {rank_shift} ranks "
            f"(Baseline #{baseline_rank} → NEXUS-X #{nexus_rank})"
        )
    elif combined_exposure >= 0.55:
        headline = (
            f"Elevated modelled exposure ({combined_exposure:.3f}) "
            f"driven by connected upstream conditions"
        )
    elif combined_exposure >= 0.25:
        headline = (
            f"Moderate modelled exposure ({combined_exposure:.3f}) "
            f"under synthetic assumptions"
        )
    else:
        headline = f"Low modelled exposure ({combined_exposure:.3f}) in current scenario"

    if len(top_drivers) == 0:
        summary = (
            f"{node_label} ({result_node_id}) has minimal incoming dependency exposure "
            f"(E = {incoming_exposure:.3f}), so combined score R = {combined_exposure:.3f} "
            f"reflects its local condition (x = {local_score:.3f})."
        )
    elif len(top_drivers) == 1:
        d = top_drivers[0]
        summary = (
            f"{node_label} ({result_node_id}) has local condition x = {local_score:.3f} "
            f"and incoming exposure E = {incoming_exposure:.3f}, primarily driven by "
            f"{d.source_label} ({d.source_id}, ΔE = +{d.marginal_contribution:.3f} at weight w = {d.weight:.2f})."
        )
    else:
        list_text = ", ".join(
            f"{d.source_label} ({d.source_id}, ΔE = +{d.marginal_contribution:.3f})"
            for d in top_drivers
        )
        driver_label = (
            f"top {len(top_drivers)} of {len(significant)} contributing upstream components"
            if len(significant) > len(top_drivers)
            else f"{len(top_drivers)} connected upstream components"
        )
        summary = (
            f"{node_label} ({result_node_id}) has elevated combined exposure R = {combined_exposure:.3f} "
            f"despite local condition x = {local_score:.3f} because {driver_label} "
            f"contribute simultaneously: {list_text}."
        )

    mode_note = (
        "Computed using Exact PDF Single-Hop mode (direct parent local scores x_i)."
        if mode == "pdf_single_hop"
        else "Computed using optional Multi-Hop Cascade Extension (propagated upstream exposures R_i)."
    )
    assumption_note = (
        "All dependency weights and condition scores are synthetic scenario assumptions, "
        "not measured operator telemetry or safety predictions."
    )

    return NodeExplanationModel(
        node_id=result_node_id,
        headline=headline,
        summary=summary,
        mode_note=mode_note,
        assumption_note=assumption_note,
        top_drivers=[
            ExplanationDriverModel(
                source_id=d.source_id,
                source_label=d.source_label,
                marginal_contribution=d.marginal_contribution,
                weight=d.weight,
                effective_upstream=d.effective_upstream,
            )
            for d in top_drivers
        ],
    )


def _rank_ids_deterministically(node_ids: list[str], scores: dict[str, float]) -> list[str]:
    eps = settings.rank_epsilon

    def cmp(a: str, b: str) -> int:
        diff = scores[b] - scores[a]
        if abs(diff) > eps:
            return -1 if diff < 0 else 1
        return -1 if a < b else (1 if a > b else 0)

    return sorted(node_ids, key=cmp_to_key(cmp))


def compute_graph_exposure_from_scores(
    graph: MetroGraphModel,
    local_scores: dict[str, float],
    mode: ExposureMode = "pdf_single_hop",
    aggregator: AggregatorMode = "weighted_mean",
) -> tuple[float, dict[str, NodeExposureResultModel], list[NodeExposureResultModel], list[NodeExposureResultModel]]:
    """Compute exact PDF Single-Hop or optional Multi-Hop Cascade exposure with C_{i->j} and explanations."""
    dag = validate_dag(graph.nodes, graph.edges)

    if dag.duplicate_node_ids or dag.duplicate_edge_ids or dag.dangling_edge_ids:
        raise InvalidGraphError(
            "Graph failed structural integrity validation.",
            details={
                "duplicate_node_ids": dag.duplicate_node_ids,
                "duplicate_edge_ids": dag.duplicate_edge_ids,
                "dangling_edge_ids": dag.dangling_edge_ids,
            },
        )

    if not dag.is_valid_dag and mode == "cascade_extension":
        raise CycleDetectedError(
            f"Multi-Hop Cascade Extension requires a valid DAG. Detected cycle nodes: {', '.join(dag.cycle_node_ids)}.",
            details={"cycle_node_ids": dag.cycle_node_ids},
        )

    node_map: dict[str, MetroNodeModel] = {n.id: n for n in graph.nodes}
    incoming: dict[str, list[DependencyEdgeModel]] = {n.id: [] for n in graph.nodes}
    for edge in graph.edges:
        if edge.source in node_map and edge.target in node_map:
            incoming[edge.target].append(edge)

    eval_order = (
        dag.topological_order
        if len(dag.topological_order) == len(graph.nodes)
        else sorted(node_map.keys())
    )

    clamped_local: dict[str, float] = {
        n.id: clamp_unit(local_scores.get(n.id, 0.0)) for n in graph.nodes
    }
    incoming_map: dict[str, float] = {}
    combined_map: dict[str, float] = {}
    contrib_map: dict[str, list[ParentContributionModel]] = {}

    for node_id in eval_order:
        parent_edges = incoming[node_id]
        terms: list[tuple[DependencyEdgeModel, float, float, float]] = []
        for edge in parent_edges:
            w = clamp_unit(edge.weight)
            upstream = (
                combined_map.get(edge.source, clamped_local[edge.source])
                if mode == "cascade_extension"
                else clamped_local[edge.source]
            )
            u = clamp_unit(upstream)
            terms.append((edge, w, u, clamp_unit(w * u)))

        ej = compute_noisy_or([t[3] for t in terms])
        xj = clamped_local[node_id]
        rj = clamp_unit(1.0 - (1.0 - xj) * (1.0 - ej))

        incoming_map[node_id] = ej
        combined_map[node_id] = rj

        # Division-free exact leave-one-out marginal contribution C_{i -> j}
        contributions: list[ParentContributionModel] = []
        for idx, (edge, w, u, _prod) in enumerate(terms):
            survival_without = 1.0
            for k, other in enumerate(terms):
                if k == idx:
                    continue
                survival_without *= 1.0 - other[3]
            ej_without = clamp_unit(1.0 - survival_without)
            marginal = clamp_unit(ej - ej_without)
            contributions.append(
                ParentContributionModel(
                    edge_id=edge.id,
                    source_id=edge.source,
                    source_label=node_map[edge.source].label,
                    weight=w,
                    effective_upstream=u,
                    marginal_contribution=marginal,
                )
            )
        contributions.sort(key=lambda c: (-c.marginal_contribution, c.source_id))
        contrib_map[node_id] = contributions

    all_ids = [n.id for n in graph.nodes]
    baseline_sorted = _rank_ids_deterministically(all_ids, clamped_local)
    nexus_sorted = _rank_ids_deterministically(all_ids, combined_map)

    baseline_rank_by_id = {nid: idx + 1 for idx, nid in enumerate(baseline_sorted)}
    nexus_rank_by_id = {nid: idx + 1 for idx, nid in enumerate(nexus_sorted)}

    nodes_result: dict[str, NodeExposureResultModel] = {}
    for node in graph.nodes:
        nid = node.id
        b_rank = baseline_rank_by_id[nid]
        n_rank = nexus_rank_by_id[nid]
        shift = b_rank - n_rank
        explanation = explain_node_exposure(
            node_map=node_map,
            result_node_id=nid,
            local_score=clamped_local[nid],
            incoming_exposure=incoming_map[nid],
            combined_exposure=combined_map[nid],
            baseline_rank=b_rank,
            nexus_rank=n_rank,
            rank_shift=shift,
            contributions=contrib_map[nid],
            mode=mode,
        )
        nodes_result[nid] = NodeExposureResultModel(
            node_id=nid,
            x_i=clamped_local[nid],
            E_j=incoming_map[nid],
            R_j=combined_map[nid],
            baseline_rank=b_rank,
            nexus_rank=n_rank,
            rank_shift=shift,
            contributions=contrib_map[nid],
            explanation=explanation,
        )

    sys_exposure = aggregate_system_exposure(graph, combined_map, aggregator)
    ordered_by_nexus = [nodes_result[nid] for nid in nexus_sorted]
    ordered_by_baseline = [nodes_result[nid] for nid in baseline_sorted]
    return sys_exposure, nodes_result, ordered_by_nexus, ordered_by_baseline


def compute_graph_exposure(
    graph: MetroGraphModel,
    conditions: dict[str, NodeConditionInput],
    mode: ExposureMode = "pdf_single_hop",
    aggregator: AggregatorMode = "weighted_mean",
) -> tuple[float, dict[str, NodeExposureResultModel], list[NodeExposureResultModel], list[NodeExposureResultModel]]:
    local_scores = {
        node.id: clamp_unit(conditions[node.id].score if node.id in conditions else 0.0)
        for node in graph.nodes
    }
    return compute_graph_exposure_from_scores(graph, local_scores, mode, aggregator)
