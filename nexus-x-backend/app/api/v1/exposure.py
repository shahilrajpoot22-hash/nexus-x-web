from __future__ import annotations

from fastapi import APIRouter

from app.data.repository import load_repository
from app.engine.exposure import compute_graph_exposure
from app.schemas.exposure import ExposureRequest, ExposureResponse
from app.schemas.graph import MetroGraphModel, NodeConditionInput

router = APIRouter(prefix="/exposure", tags=["Exposure"])


def resolve_graph_and_conditions(
    preset_id: str | None,
    conditions_override: dict[str, NodeConditionInput] | None,
    graph_override: MetroGraphModel | None,
) -> tuple[MetroGraphModel, dict[str, NodeConditionInput], str | None]:
    """Resolve graph and conditions from preset defaults plus optional overrides."""
    repo = load_repository()
    graph = graph_override if graph_override is not None else repo.graph

    if preset_id is not None:
        preset = repo.get_preset(preset_id)
        base_conditions = {nid: c.model_copy(deep=True) for nid, c in preset.conditions.items()}
        resolved_preset_id: str | None = preset.id
    elif conditions_override is None:
        preset = repo.get_preset(None)
        base_conditions = {nid: c.model_copy(deep=True) for nid, c in preset.conditions.items()}
        resolved_preset_id = preset.id
    else:
        base_conditions = {}
        resolved_preset_id = None

    if conditions_override is not None:
        for nid, cond in conditions_override.items():
            base_conditions[nid] = cond

    return graph, base_conditions, resolved_preset_id


@router.post(
    "",
    response_model=ExposureResponse,
    summary="Calculate Noisy-OR exposure (Exact PDF Single-Hop or Cascade Extension)",
)
def calculate_exposure(payload: ExposureRequest) -> ExposureResponse:
    graph, conditions, resolved_preset_id = resolve_graph_and_conditions(
        payload.preset_id,
        payload.conditions,
        payload.graph,
    )
    sys_exposure, nodes_map, ordered_nexus, ordered_baseline = compute_graph_exposure(
        graph=graph,
        conditions=conditions,
        mode=payload.exposure_mode,
        aggregator=payload.aggregator_mode,
    )
    return ExposureResponse(
        network_id=graph.id,
        preset_id=resolved_preset_id,
        exposure_mode=payload.exposure_mode,
        aggregator_mode=payload.aggregator_mode,
        system_exposure=sys_exposure,
        nodes=nodes_map,
        ordered_by_nexus=ordered_nexus,
        ordered_by_baseline=ordered_baseline,
    )
