from __future__ import annotations

from pydantic import BaseModel, Field

from app.schemas.graph import ComponentState, StrictModel, SyntheticResponseBase


class LikelihoodTriple(StrictModel):
    normal: float = Field(ge=0.0, le=1.0)
    degraded: float = Field(ge=0.0, le=1.0)
    failed: float = Field(ge=0.0, le=1.0)


class BayesianEvidenceNodeInput(StrictModel):
    node_id: str = Field(min_length=1, max_length=64)
    label: str = Field(min_length=1, max_length=128)
    subsystem_label: str = ""
    likelihood_given_t: LikelihoodTriple
    likelihood_given_not_t: LikelihoodTriple


class BayesianSpecInput(StrictModel):
    id: str = Field(default="CUSTOM-BN", min_length=1, max_length=64)
    target_event_id: str = "OPS-03"
    target_event_label: str = "Elevated Train Operations Vulnerability (T)"
    description: str = ""
    prior_t: float = Field(ge=0.0, le=1.0)
    evidence_nodes: list[BayesianEvidenceNodeInput] = Field(min_length=1)


class BayesianPosteriorRequest(StrictModel):
    evidence: dict[str, ComponentState] = Field(
        default_factory=dict,
        description="Observed discrete states mapped by evidence node ID.",
    )
    prior_t: float | None = Field(
        default=None,
        ge=0.0,
        le=1.0,
        description="Optional override for synthetic prior P(T).",
    )
    custom_cpt: BayesianSpecInput | None = Field(
        default=None,
        description="Optional custom synthetic CPT specification. Rows must lie in [0, 1] and sum to 1.0 ± 1e-6.",
    )
    sensitivity_steps: int = Field(default=19, ge=2, le=100)


class BayesianSensitivityPoint(BaseModel):
    prior_t: float
    posterior_t: float


class BayesianPosteriorResponse(SyntheticResponseBase):
    spec_id: str
    target_event_label: str
    prior_t: float
    likelihood_given_t: float
    likelihood_given_not_t: float
    evidence_probability: float
    posterior_t: float
    evidence: dict[str, ComponentState]
    sensitivity_curve: list[BayesianSensitivityPoint]
