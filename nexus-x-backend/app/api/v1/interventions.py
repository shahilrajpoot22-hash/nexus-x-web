from __future__ import annotations

from fastapi import APIRouter

from app.api.v1.exposure import resolve_graph_and_conditions
from app.data.repository import load_repository
from app.engine.interventions import rank_interventions
from app.schemas.interventions import InterventionRankRequest, InterventionRankResponse

router = APIRouter(prefix="/interventions", tags=["Interventions"])


@router.post(
    "/rank",
    response_model=InterventionRankResponse,
    summary="Rank hypothetical inspection/verification actions by Priority(a)",
)
def rank_interventions_endpoint(payload: InterventionRankRequest) -> InterventionRankResponse:
    repo = load_repository()
    graph, conditions, resolved_preset_id = resolve_graph_and_conditions(
        payload.preset_id,
        payload.conditions,
        payload.graph,
    )
    actions = repo.get_interventions(payload.action_ids)
    rankings = rank_interventions(
        graph=graph,
        conditions=conditions,
        actions=actions,
        exposure_mode=payload.exposure_mode,
        aggregator_mode=payload.aggregator_mode,
        method=payload.method,
        trials=payload.trials,
        seed=payload.seed,
        threshold_tau=payload.threshold_tau,
        effort_overrides=payload.effort_overrides,
    )
    return InterventionRankResponse(
        network_id=graph.id,
        preset_id=resolved_preset_id,
        exposure_mode=payload.exposure_mode,
        aggregator_mode=payload.aggregator_mode,
        method=payload.method,
        rankings=rankings,
    )
