from __future__ import annotations

from fastapi import APIRouter

from app.data.repository import load_repository
from app.engine.bayesian import compute_bayesian_posterior
from app.schemas.bayesian import BayesianPosteriorRequest, BayesianPosteriorResponse

router = APIRouter(prefix="/bayesian", tags=["Bayesian"])


@router.post(
    "/posterior",
    response_model=BayesianPosteriorResponse,
    summary="Compute exact Bayes posterior P(T | e) and prior sensitivity sweep",
)
def bayesian_posterior_endpoint(payload: BayesianPosteriorRequest) -> BayesianPosteriorResponse:
    repo = load_repository()
    spec = payload.custom_cpt if payload.custom_cpt is not None else repo.bayesian_spec
    return compute_bayesian_posterior(
        spec=spec,
        evidence=payload.evidence,
        override_prior_t=payload.prior_t,
        sensitivity_steps=payload.sensitivity_steps,
        strict_cpt=True,
    )
