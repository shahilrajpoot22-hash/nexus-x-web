from __future__ import annotations

from app.data.repository import InterventionDefinition
from app.engine.exposure import clamp_unit, compute_graph_exposure, derive_distribution_from_score, normalize_distribution
from app.engine.monte_carlo import run_monte_carlo_simulation
from app.schemas.graph import (
    AggregatorMode,
    ExposureMode,
    MetroGraphModel,
    NodeConditionInput,
    NodeStateDistribution,
)
from app.schemas.interventions import InterventionMethod, InterventionRankingItemModel


def apply_intervention_action(
    graph: MetroGraphModel,
    conditions: dict[str, NodeConditionInput],
    action: InterventionDefinition,
) -> tuple[MetroGraphModel, dict[str, NodeConditionInput]]:
    """Immutably apply a hypothetical inspection/verification action to cloned graph & conditions."""
    next_edges = []
    for edge in graph.edges:
        adj = action.edge_adjustments.get(edge.id)
        if not adj:
            next_edges.append(edge.model_copy(deep=True))
        else:
            mult = adj.get("weightMultiplier", 1.0)
            next_edges.append(
                edge.model_copy(
                    update={
                        "weight": clamp_unit(edge.weight * mult),
                        "provenance": "user_assumption",
                    }
                )
            )

    next_conditions: dict[str, NodeConditionInput] = {}
    for node in graph.nodes:
        base = conditions.get(node.id)
        if base is None:
            continue
        adj = action.node_adjustments.get(node.id)
        if not adj:
            next_conditions[node.id] = base.model_copy(deep=True)
            continue

        score_mult = adj.get("scoreMultiplier", 1.0)
        next_score = clamp_unit(base.score * score_mult)
        if "scoreCap" in adj:
            next_score = min(next_score, clamp_unit(adj["scoreCap"]))

        prob_mult = adj.get("probMultiplier", 1.0)
        base_dist = base.distribution or derive_distribution_from_score(base.score)
        norm_base = normalize_distribution(base_dist)
        next_degraded = clamp_unit(norm_base["degraded"] * prob_mult)
        next_failed = clamp_unit(norm_base["failed"] * prob_mult)
        next_normal = max(0.01, 1.0 - next_degraded - next_failed)
        norm = normalize_distribution(
            {"normal": next_normal, "degraded": next_degraded, "failed": next_failed}
        )

        next_conditions[node.id] = NodeConditionInput(
            score=next_score,
            degraded_probability=clamp_unit(norm["degraded"] + norm["failed"]),
            distribution=NodeStateDistribution(**norm),
            provenance="user_assumption",
        )

    next_graph = graph.model_copy(update={"edges": next_edges}, deep=True)
    return next_graph, next_conditions


def rank_interventions(
    graph: MetroGraphModel,
    conditions: dict[str, NodeConditionInput],
    actions: list[InterventionDefinition],
    *,
    exposure_mode: ExposureMode = "pdf_single_hop",
    aggregator_mode: AggregatorMode = "weighted_mean",
    method: InterventionMethod = "deterministic",
    trials: int = 1000,
    seed: int = 20261222,
    threshold_tau: float = 0.55,
    effort_overrides: dict[str, float] | None = None,
) -> list[InterventionRankingItemModel]:
    """Rank hypothetical candidate actions using Priority(a) = [E(S_before) - E(S_after)] / Effort(a)."""
    if method == "monte_carlo_paired":
        exposure_before = run_monte_carlo_simulation(
            graph,
            conditions,
            trials=trials,
            seed=seed,
            threshold_tau=threshold_tau,
            exposure_mode=exposure_mode,
            aggregator_mode=aggregator_mode,
        ).mean_exposure
    else:
        exposure_before, _, _, _ = compute_graph_exposure(
            graph, conditions, exposure_mode, aggregator_mode
        )

    items: list[InterventionRankingItemModel] = []
    overrides = effort_overrides or {}

    for action in actions:
        effort = overrides.get(action.id, action.effort)
        mod_graph, mod_conditions = apply_intervention_action(graph, conditions, action)

        if method == "monte_carlo_paired":
            exposure_after = run_monte_carlo_simulation(
                mod_graph,
                mod_conditions,
                trials=trials,
                seed=seed,
                threshold_tau=threshold_tau,
                exposure_mode=exposure_mode,
                aggregator_mode=aggregator_mode,
            ).mean_exposure
        else:
            exposure_after, _, _, _ = compute_graph_exposure(
                mod_graph, mod_conditions, exposure_mode, aggregator_mode
            )

        reduction = exposure_before - exposure_after
        priority = reduction / effort

        items.append(
            InterventionRankingItemModel(
                action_id=action.id,
                title=action.title,
                target_type=action.target_type,  # type: ignore[arg-type]
                effort=effort,
                exposure_before=exposure_before,
                exposure_after=exposure_after,
                exposure_reduction=reduction,
                priority_score=priority,
                method=method,
                caveat=action.caveat,
            )
        )

    items.sort(key=lambda r: (-r.priority_score, r.action_id))
    return items
