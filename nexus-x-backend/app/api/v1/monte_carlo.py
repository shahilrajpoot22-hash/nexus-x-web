from __future__ import annotations

from fastapi import APIRouter

from app.api.v1.exposure import resolve_graph_and_conditions
from app.engine.monte_carlo import run_monte_carlo_simulation
from app.schemas.monte_carlo import MonteCarloRequest, MonteCarloResponse

router = APIRouter(prefix="/monte-carlo", tags=["Monte Carlo"])


@router.post(
    "",
    response_model=MonteCarloResponse,
    summary="Run vectorized seeded NumPy Monte Carlo simulation",
)
def monte_carlo_endpoint(payload: MonteCarloRequest) -> MonteCarloResponse:
    graph, conditions, _ = resolve_graph_and_conditions(
        payload.preset_id,
        payload.conditions,
        payload.graph,
    )
    return run_monte_carlo_simulation(
        graph=graph,
        conditions=conditions,
        trials=payload.trials,
        seed=payload.seed,
        threshold_tau=payload.threshold_tau,
        exposure_mode=payload.exposure_mode,
        aggregator_mode=payload.aggregator_mode,
        histogram_bins=payload.histogram_bins,
        max_convergence_points=payload.max_convergence_points,
        state_ranges=payload.state_ranges,
    )
