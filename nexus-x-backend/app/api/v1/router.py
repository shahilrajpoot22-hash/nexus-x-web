from __future__ import annotations

from fastapi import APIRouter

from app.api.v1 import bayesian, exposure, graph, interventions, monte_carlo, scenarios

api_v1_router = APIRouter()
api_v1_router.include_router(graph.router)
api_v1_router.include_router(exposure.router)
api_v1_router.include_router(bayesian.router)
api_v1_router.include_router(monte_carlo.router)
api_v1_router.include_router(scenarios.router)
api_v1_router.include_router(interventions.router)
