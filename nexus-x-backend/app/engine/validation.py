from __future__ import annotations

import time
from datetime import datetime, timezone

from app.engine.exposure import clamp_unit, compute_graph_exposure
from app.schemas.graph import AggregatorMode, ExposureMode, MetroGraphModel, PresetSummary
from app.schemas.scenarios import (
    ScenarioValidationResponse,
    ScenarioValidationRowModel,
    TargetDetailModel,
    WeightSensitivityRowModel,
)


def run_validation_suite(
    graph: MetroGraphModel,
    presets: list[PresetSummary],
    *,
    exposure_mode: ExposureMode = "pdf_single_hop",
    aggregator_mode: AggregatorMode = "weighted_mean",
    sensitivity_preset_id: str = "hidden_interaction_pdf",
) -> ScenarioValidationResponse:
    """Execute the 5-step synthetic validation plan from PDF page 5 with real measured runtime."""
    suite_start = time.perf_counter()
    planted = [p for p in presets if p.is_planted_interaction and p.planted_target_node_ids]

    scenario_rows: list[ScenarioValidationRowModel] = []
    for preset in planted:
        start = time.perf_counter()
        _, nodes_res, _, _ = compute_graph_exposure(
            graph, preset.conditions, exposure_mode, aggregator_mode
        )
        elapsed = max(0.0, (time.perf_counter() - start) * 1000.0)

        details: list[TargetDetailModel] = []
        for nid in preset.planted_target_node_ids:
            node_r = nodes_res.get(nid)
            details.append(
                TargetDetailModel(
                    node_id=nid,
                    baseline_rank=node_r.baseline_rank if node_r else len(graph.nodes),
                    nexus_rank=node_r.nexus_rank if node_r else len(graph.nodes),
                    rank_shift=node_r.rank_shift if node_r else 0,
                    local_score=node_r.x_i if node_r else 0.0,
                    combined_exposure=node_r.R_j if node_r else 0.0,
                )
            )

        scenario_rows.append(
            ScenarioValidationRowModel(
                preset_id=preset.id,
                preset_name=preset.name,
                planted_target_node_ids=preset.planted_target_node_ids,
                baseline_top3_hits=sum(1 for d in details if d.baseline_rank <= 3),
                nexus_top3_hits=sum(1 for d in details if d.nexus_rank <= 3),
                baseline_top5_hits=sum(1 for d in details if d.baseline_rank <= 5),
                nexus_top5_hits=sum(1 for d in details if d.nexus_rank <= 5),
                target_count=len(details),
                target_details=details,
                runtime_ms=elapsed,
            )
        )

    target_preset = next(
        (p for p in presets if p.id == sensitivity_preset_id),
        planted[0] if planted else presets[0],
    )
    nominal_sys, _, _, _ = compute_graph_exposure(
        graph, target_preset.conditions, exposure_mode, aggregator_mode
    )

    factors = [0.8, 0.9, 1.0, 1.1, 1.2]
    sensitivity_rows: list[WeightSensitivityRowModel] = []
    for factor in factors:
        perturbed_edges = [
            e.model_copy(update={"weight": clamp_unit(e.weight * factor)}) for e in graph.edges
        ]
        perturbed_graph = graph.model_copy(update={"edges": perturbed_edges}, deep=True)
        sys_exp, _, ordered_nexus, _ = compute_graph_exposure(
            perturbed_graph, target_preset.conditions, exposure_mode, aggregator_mode
        )
        top = ordered_nexus[0] if ordered_nexus else None
        pct = round((factor - 1.0) * 100)
        label = "Nominal (0%)" if pct == 0 else f"{'+' if pct > 0 else ''}{pct}% weights"
        sensitivity_rows.append(
            WeightSensitivityRowModel(
                perturbation_factor=factor,
                label=label,
                system_exposure=sys_exp,
                delta_from_nominal=sys_exp - nominal_sys,
                top_node_id=top.node_id if top else "",
                top_node_exposure=top.R_j if top else 0.0,
            )
        )

    total_ms = max(0.0, (time.perf_counter() - suite_start) * 1000.0)
    return ScenarioValidationResponse(
        exposure_mode=exposure_mode,
        aggregator_mode=aggregator_mode,
        scenarios=scenario_rows,
        sensitivity_sweep=sensitivity_rows,
        total_runtime_ms=total_ms,
        executed_at_iso=datetime.now(timezone.utc).isoformat(),
    )
