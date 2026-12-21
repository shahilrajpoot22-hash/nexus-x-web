from __future__ import annotations

import time

import numpy as np

from app.core.config import settings
from app.core.errors import CycleDetectedError, InvalidGraphError
from app.engine.dag import validate_dag
from app.engine.exposure import clamp_unit, derive_distribution_from_score, normalize_distribution
from app.schemas.graph import (
    AggregatorMode,
    ExposureMode,
    MetroGraphModel,
    NodeConditionInput,
)
from app.schemas.monte_carlo import (
    ConvergencePointModel,
    HistogramBinModel,
    MonteCarloResponse,
    PercentilesModel,
    StateScoreRangesModel,
)

DEFAULT_STATE_RANGES = StateScoreRangesModel()


def run_monte_carlo_simulation(
    graph: MetroGraphModel,
    conditions: dict[str, NodeConditionInput],
    *,
    trials: int = 2000,
    seed: int = 20261222,
    threshold_tau: float = 0.55,
    exposure_mode: ExposureMode = "pdf_single_hop",
    aggregator_mode: AggregatorMode = "weighted_mean",
    histogram_bins: int = 20,
    max_convergence_points: int = 60,
    state_ranges: StateScoreRangesModel | None = None,
) -> MonteCarloResponse:
    """Vectorized NumPy Monte Carlo simulation (PDF §3.E) using deterministic PCG64 seed.

    Precomputes DAG topological order once outside trial evaluation, then propagates all
    N trials simultaneously as float64 NumPy arrays.
    """
    started = time.perf_counter()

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
    if not dag.is_valid_dag and exposure_mode == "cascade_extension":
        raise CycleDetectedError(
            f"Multi-Hop Cascade Extension requires a valid DAG. Detected cycle nodes: {', '.join(dag.cycle_node_ids)}.",
            details={"cycle_node_ids": dag.cycle_node_ids},
        )

    ranges = state_ranges or DEFAULT_STATE_RANGES
    tau = clamp_unit(threshold_tau)
    rng = np.random.Generator(np.random.PCG64(int(seed) & 0xFFFFFFFF))

    eval_order = (
        dag.topological_order
        if len(dag.topological_order) == len(graph.nodes)
        else sorted(n.id for n in graph.nodes)
    )
    node_map = {n.id: n for n in graph.nodes}
    incoming: dict[str, list[tuple[str, float]]] = {n.id: [] for n in graph.nodes}
    for edge in graph.edges:
        if edge.source in node_map and edge.target in node_map:
            incoming[edge.target].append((edge.source, clamp_unit(edge.weight)))

    # 1. Sample local scores x_i^(k) for all nodes across N trials in vectorized batches
    lo_n, hi_n = min(ranges.normal), max(ranges.normal)
    lo_d, hi_d = min(ranges.degraded), max(ranges.degraded)
    lo_f, hi_f = min(ranges.failed), max(ranges.failed)

    sampled_local: dict[str, np.ndarray] = {}
    for nid in eval_order:
        cond = conditions.get(nid)
        if cond is not None and cond.distribution is not None:
            dist = normalize_distribution(cond.distribution)
        elif cond is not None:
            dist = normalize_distribution(derive_distribution_from_score(cond.score))
        else:
            dist = {"normal": 0.90, "degraded": 0.08, "failed": 0.02}

        u_state = rng.random(trials)
        u_score = rng.random(trials)

        is_normal = u_state < dist["normal"]
        is_degraded = (~is_normal) & (u_state < dist["normal"] + dist["degraded"])

        x_arr = np.where(
            is_normal,
            lo_n + u_score * (hi_n - lo_n),
            np.where(
                is_degraded,
                lo_d + u_score * (hi_d - lo_d),
                lo_f + u_score * (hi_f - lo_f),
            ),
        )
        sampled_local[nid] = np.clip(x_arr, 0.0, 1.0)

    # 2. Vectorized propagation through precomputed topological order
    combined: dict[str, np.ndarray] = {}
    for nid in eval_order:
        parent_pairs = incoming[nid]
        if not parent_pairs:
            ej = np.zeros(trials, dtype=np.float64)
        else:
            survival = np.ones(trials, dtype=np.float64)
            for src_id, w in parent_pairs:
                upstream = (
                    combined[src_id]
                    if exposure_mode == "cascade_extension"
                    else sampled_local[src_id]
                )
                survival *= 1.0 - np.clip(w * upstream, 0.0, 1.0)
            ej = np.clip(1.0 - survival, 0.0, 1.0)
        xj = sampled_local[nid]
        combined[nid] = np.clip(1.0 - (1.0 - xj) * (1.0 - ej), 0.0, 1.0)

    # 3. Aggregate scalar system exposure S_k across trials
    if aggregator_mode == "peak_node":
        stacked = np.vstack([combined[n.id] for n in graph.nodes])
        s_k = np.max(stacked, axis=0)
    elif aggregator_mode == "top_level_ops":
        if settings.top_level_ops_node_id in combined:
            s_k = combined[settings.top_level_ops_node_id]
        else:
            fallback_node = sorted(graph.nodes, key=lambda n: (-n.layer, n.id))[0]
            s_k = combined[fallback_node.id]
    else:
        weights = np.array(
            [n.criticality_weight if n.criticality_weight > 0 else 1.0 for n in graph.nodes],
            dtype=np.float64,
        )
        stacked = np.vstack([combined[n.id] for n in graph.nodes])
        s_k = np.clip(np.average(stacked, axis=0, weights=weights), 0.0, 1.0)

    # 4. Summary statistics matching TS definitions
    mean_exposure = float(np.mean(s_k))
    std_dev = float(np.std(s_k, ddof=1)) if trials > 1 else 0.0
    exceedance_count = int(np.count_nonzero(s_k >= tau))
    exceedance_probability = exceedance_count / trials

    p5, p50, p90, p95 = np.percentile(s_k, [5.0, 50.0, 90.0, 95.0], method="linear")

    # 5. Exact uniform binning in [0, 1] matching TS histogram logic
    bin_indices = np.minimum(histogram_bins - 1, np.floor(s_k * histogram_bins).astype(np.int64))
    bin_counts = np.bincount(bin_indices, minlength=histogram_bins)
    histogram = [
        HistogramBinModel(
            bin_start=idx / histogram_bins,
            bin_end=(idx + 1) / histogram_bins,
            label=f"{idx / histogram_bins:.2f}",
            count=int(bin_counts[idx]),
            exceeds_tau=((idx + 1) / histogram_bins) > tau,
        )
        for idx in range(histogram_bins)
    ]

    # 6. Running-mean convergence trace
    cum_mean = np.cumsum(s_k) / np.arange(1, trials + 1, dtype=np.float64)
    conv_step = max(1, trials // max_convergence_points)
    conv_indices = list(range(conv_step - 1, trials, conv_step))
    if not conv_indices or conv_indices[-1] != trials - 1:
        conv_indices.append(trials - 1)
    convergence = [
        ConvergencePointModel(trial=idx + 1, running_mean=float(cum_mean[idx]))
        for idx in conv_indices
    ]

    elapsed_ms = max(0.0, (time.perf_counter() - started) * 1000.0)

    return MonteCarloResponse(
        network_id=graph.id,
        trials=trials,
        seed=seed,
        threshold_tau=tau,
        exposure_mode=exposure_mode,
        aggregator_mode=aggregator_mode,
        mean_exposure=mean_exposure,
        std_dev=std_dev,
        exceedance_count=exceedance_count,
        exceedance_probability=exceedance_probability,
        percentiles=PercentilesModel(
            p5=float(p5),
            p50=float(p50),
            p90=float(p90),
            p95=float(p95),
        ),
        histogram=histogram,
        convergence=convergence,
        runtime_ms=elapsed_ms,
    )
