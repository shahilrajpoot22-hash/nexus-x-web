from __future__ import annotations

from fastapi import APIRouter

from app.api.v1.exposure import resolve_graph_and_conditions
from app.data.repository import load_repository
from app.engine.exposure import compute_graph_exposure
from app.engine.validation import run_validation_suite
from app.schemas.exposure import ExposureResponse
from app.schemas.scenarios import (
    NodeDeltaModel,
    PresetMatrixRowModel,
    ScenarioCompareRequest,
    ScenarioCompareResponse,
    ScenarioValidationRequest,
    ScenarioValidationResponse,
)

router = APIRouter(prefix="/scenarios", tags=["Scenarios"])


@router.post(
    "/compare",
    response_model=ScenarioCompareResponse,
    summary="Compare two synthetic scenarios side-by-side with node deltas and preset matrix",
)
def compare_scenarios(payload: ScenarioCompareRequest) -> ScenarioCompareResponse:
    repo = load_repository()

    graph_a, cond_a, preset_id_a = resolve_graph_and_conditions(
        payload.scenario_a.preset_id,
        payload.scenario_a.conditions,
        payload.scenario_a.graph,
    )
    graph_b, cond_b, preset_id_b = resolve_graph_and_conditions(
        payload.scenario_b.preset_id,
        payload.scenario_b.conditions,
        payload.scenario_b.graph,
    )

    sys_a, nodes_a, ord_n_a, ord_b_a = compute_graph_exposure(
        graph_a, cond_a, payload.exposure_mode, payload.aggregator_mode
    )
    sys_b, nodes_b, ord_n_b, ord_b_b = compute_graph_exposure(
        graph_b, cond_b, payload.exposure_mode, payload.aggregator_mode
    )

    label_a = (
        payload.scenario_a.label
        or (repo.get_preset(preset_id_a).name if preset_id_a else "Custom Scenario A")
    )
    label_b = (
        payload.scenario_b.label
        or (repo.get_preset(preset_id_b).name if preset_id_b else "Custom Scenario B")
    )

    summary_a = ExposureResponse(
        network_id=graph_a.id,
        preset_id=preset_id_a,
        exposure_mode=payload.exposure_mode,
        aggregator_mode=payload.aggregator_mode,
        system_exposure=sys_a,
        nodes=nodes_a,
        ordered_by_nexus=ord_n_a,
        ordered_by_baseline=ord_b_a,
    )
    summary_b = ExposureResponse(
        network_id=graph_b.id,
        preset_id=preset_id_b,
        exposure_mode=payload.exposure_mode,
        aggregator_mode=payload.aggregator_mode,
        system_exposure=sys_b,
        nodes=nodes_b,
        ordered_by_nexus=ord_n_b,
        ordered_by_baseline=ord_b_b,
    )

    node_deltas: list[NodeDeltaModel] = []
    for node in graph_a.nodes:
        ra = nodes_a.get(node.id)
        rb = nodes_b.get(node.id)
        if ra is None or rb is None:
            continue
        node_deltas.append(
            NodeDeltaModel(
                node_id=node.id,
                x_a=ra.x_i,
                x_b=rb.x_i,
                r_a=ra.R_j,
                r_b=rb.R_j,
                delta_r=rb.R_j - ra.R_j,
                rank_a=ra.nexus_rank,
                rank_b=rb.nexus_rank,
            )
        )

    preset_matrix: list[PresetMatrixRowModel] | None = None
    if payload.include_preset_matrix:
        preset_matrix = []
        for preset in repo.presets:
            s_sys, _, s_ord, _ = compute_graph_exposure(
                repo.graph, preset.conditions, "pdf_single_hop", payload.aggregator_mode
            )
            c_sys, _, _, _ = compute_graph_exposure(
                repo.graph, preset.conditions, "cascade_extension", payload.aggregator_mode
            )
            top = s_ord[0] if s_ord else None
            preset_matrix.append(
                PresetMatrixRowModel(
                    id=preset.id,
                    name=preset.short_name,
                    full_name=preset.name,
                    single_hop_system_exposure=s_sys,
                    cascade_system_exposure=c_sys,
                    top_node_id=top.node_id if top else "",
                    top_node_exposure=top.R_j if top else 0.0,
                    max_rank_shift=max((n.rank_shift for n in s_ord), default=0),
                    elevated_count=sum(1 for n in s_ord if n.R_j >= 0.45),
                )
            )

    return ScenarioCompareResponse(
        exposure_mode=payload.exposure_mode,
        aggregator_mode=payload.aggregator_mode,
        label_a=label_a,
        label_b=label_b,
        summary_a=summary_a,
        summary_b=summary_b,
        delta_system_exposure=sys_b - sys_a,
        node_deltas=node_deltas,
        preset_matrix=preset_matrix,
    )


@router.post(
    "/validate",
    response_model=ScenarioValidationResponse,
    summary="Run live PDF Page 5 synthetic validation benchmark",
)
def validate_scenarios(payload: ScenarioValidationRequest) -> ScenarioValidationResponse:
    repo = load_repository()
    return run_validation_suite(
        graph=repo.graph,
        presets=repo.presets,
        exposure_mode=payload.exposure_mode,
        aggregator_mode=payload.aggregator_mode,
        sensitivity_preset_id=payload.sensitivity_preset_id,
    )
