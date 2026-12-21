from __future__ import annotations

from pydantic import BaseModel, Field

from app.schemas.exposure import ExposureResponse
from app.schemas.graph import (
    AggregatorMode,
    ExposureMode,
    MetroGraphModel,
    NodeConditionInput,
    StrictModel,
    SyntheticResponseBase,
)


class ScenarioInput(StrictModel):
    preset_id: str | None = None
    label: str | None = None
    conditions: dict[str, NodeConditionInput] | None = None
    graph: MetroGraphModel | None = None


class ScenarioCompareRequest(StrictModel):
    scenario_a: ScenarioInput
    scenario_b: ScenarioInput
    exposure_mode: ExposureMode = "pdf_single_hop"
    aggregator_mode: AggregatorMode = "weighted_mean"
    include_preset_matrix: bool = True


class NodeDeltaModel(BaseModel):
    node_id: str
    x_a: float
    x_b: float
    r_a: float
    r_b: float
    delta_r: float
    rank_a: int
    rank_b: int


class PresetMatrixRowModel(BaseModel):
    id: str
    name: str
    full_name: str
    single_hop_system_exposure: float
    cascade_system_exposure: float
    top_node_id: str
    top_node_exposure: float
    max_rank_shift: int
    elevated_count: int


class ScenarioCompareResponse(SyntheticResponseBase):
    exposure_mode: ExposureMode
    aggregator_mode: AggregatorMode
    label_a: str
    label_b: str
    summary_a: ExposureResponse
    summary_b: ExposureResponse
    delta_system_exposure: float
    node_deltas: list[NodeDeltaModel]
    preset_matrix: list[PresetMatrixRowModel] | None = None


class ScenarioValidationRequest(StrictModel):
    exposure_mode: ExposureMode = "pdf_single_hop"
    aggregator_mode: AggregatorMode = "weighted_mean"
    sensitivity_preset_id: str = "hidden_interaction_pdf"


class TargetDetailModel(BaseModel):
    node_id: str
    baseline_rank: int
    nexus_rank: int
    rank_shift: int
    local_score: float
    combined_exposure: float


class ScenarioValidationRowModel(BaseModel):
    preset_id: str
    preset_name: str
    planted_target_node_ids: list[str]
    baseline_top3_hits: int
    nexus_top3_hits: int
    baseline_top5_hits: int
    nexus_top5_hits: int
    target_count: int
    target_details: list[TargetDetailModel]
    runtime_ms: float


class WeightSensitivityRowModel(BaseModel):
    perturbation_factor: float
    label: str
    system_exposure: float
    delta_from_nominal: float
    top_node_id: str
    top_node_exposure: float


class ScenarioValidationResponse(SyntheticResponseBase):
    exposure_mode: ExposureMode
    aggregator_mode: AggregatorMode
    scenarios: list[ScenarioValidationRowModel]
    sensitivity_sweep: list[WeightSensitivityRowModel]
    total_runtime_ms: float
    executed_at_iso: str
