from __future__ import annotations

from pydantic import BaseModel, Field

from app.schemas.graph import (
    AggregatorMode,
    ExposureMode,
    MetroGraphModel,
    NodeConditionInput,
    StrictModel,
    SyntheticResponseBase,
)


class ParentContributionModel(BaseModel):
    edge_id: str
    source_id: str
    source_label: str
    weight: float
    effective_upstream: float
    marginal_contribution: float


class ExplanationDriverModel(BaseModel):
    source_id: str
    source_label: str
    marginal_contribution: float
    weight: float
    effective_upstream: float


class NodeExplanationModel(BaseModel):
    node_id: str
    headline: str
    summary: str
    mode_note: str
    assumption_note: str
    top_drivers: list[ExplanationDriverModel]


class NodeExposureResultModel(BaseModel):
    node_id: str
    x_i: float
    E_j: float
    R_j: float
    baseline_rank: int
    nexus_rank: int
    rank_shift: int
    contributions: list[ParentContributionModel]
    explanation: NodeExplanationModel


class ExposureRequest(StrictModel):
    preset_id: str | None = Field(
        default=None,
        description="Optional preset ID from /api/v1/graph. Defaults to hidden_interaction_pdf if neither preset_id nor conditions is supplied.",
    )
    conditions: dict[str, NodeConditionInput] | None = Field(
        default=None,
        description="Optional per-node condition overrides x_i in [0, 1].",
    )
    graph: MetroGraphModel | None = Field(
        default=None,
        description="Optional custom synthetic DAG. Defaults to SYNTH-METRO-16.",
    )
    exposure_mode: ExposureMode = "pdf_single_hop"
    aggregator_mode: AggregatorMode = "weighted_mean"


class ExposureResponse(SyntheticResponseBase):
    network_id: str
    preset_id: str | None
    exposure_mode: ExposureMode
    aggregator_mode: AggregatorMode
    system_exposure: float
    nodes: dict[str, NodeExposureResultModel]
    ordered_by_nexus: list[NodeExposureResultModel]
    ordered_by_baseline: list[NodeExposureResultModel]
