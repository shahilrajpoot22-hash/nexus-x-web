from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.core.config import SYNTHETIC_DISCLAIMER, SYNTHETIC_PROVENANCE

SubsystemId = Literal["power", "communications", "station", "signalling", "operations"]
ProvenanceTag = Literal["synthetic_default", "user_assumption", "verified_input_disabled"]
ComponentState = Literal["normal", "degraded", "failed"]
ExposureMode = Literal["pdf_single_hop", "cascade_extension"]
AggregatorMode = Literal["weighted_mean", "peak_node", "top_level_ops"]


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


class SyntheticResponseBase(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)
    data_provenance: Literal["synthetic_research_prototype"] = Field(
        default=SYNTHETIC_PROVENANCE,
        description="Explicitly marks all outputs as derived from a synthetic research prototype.",
    )
    disclaimer: str = Field(
        default=SYNTHETIC_DISCLAIMER,
        description="Mandatory research integrity and synthetic-data disclaimer.",
    )


class Vec3(StrictModel):
    x: float
    y: float
    z: float


class NodeStateDistribution(StrictModel):
    normal: float = Field(ge=0.0, le=1.0)
    degraded: float = Field(ge=0.0, le=1.0)
    failed: float = Field(ge=0.0, le=1.0)


class NodeConditionInput(StrictModel):
    score: float = Field(ge=0.0, le=1.0, description="Local degradation score x_i in [0, 1].")
    degraded_probability: float | None = Field(default=None, ge=0.0, le=1.0)
    distribution: NodeStateDistribution | None = None
    provenance: ProvenanceTag = "user_assumption"


class MetroNodeModel(StrictModel):
    id: str = Field(min_length=1, max_length=64)
    label: str = Field(min_length=1, max_length=128)
    short_label: str = Field(min_length=1, max_length=64)
    subsystem: SubsystemId
    layer: Literal[1, 2, 3, 4, 5]
    position: Vec3 = Field(default_factory=lambda: Vec3(x=0.0, y=0.0, z=0.0))
    criticality_weight: float = Field(gt=0.0, description="Positive synthetic criticality weight c_j.")
    description: str = ""
    provenance: ProvenanceTag = "synthetic_default"


class DependencyEdgeModel(StrictModel):
    id: str = Field(min_length=1, max_length=128)
    source: str = Field(min_length=1, max_length=64)
    target: str = Field(min_length=1, max_length=64)
    weight: float = Field(ge=0.0, le=1.0, description="Assumed dependency strength w_ij in [0, 1].")
    rationale: str = ""
    provenance: ProvenanceTag = "synthetic_default"


class MetroGraphModel(StrictModel):
    id: str = Field(default="CUSTOM-GRAPH", min_length=1, max_length=64)
    name: str = Field(default="Custom Synthetic Graph", min_length=1, max_length=128)
    description: str = ""
    nodes: list[MetroNodeModel] = Field(min_length=1)
    edges: list[DependencyEdgeModel] = Field(default_factory=list)


class SubsystemLayerMeta(BaseModel):
    id: SubsystemId
    label: str
    layer: int
    color: str
    y: float


class PresetSummary(BaseModel):
    id: str
    name: str
    short_name: str
    tagline: str
    description: str
    is_planted_interaction: bool
    is_pdf_hypothetical: bool
    planted_target_node_ids: list[str]
    conditions: dict[str, NodeConditionInput]


class GraphResponse(SyntheticResponseBase):
    network_id: str
    top_level_ops_node_id: str
    graph: MetroGraphModel
    subsystems: list[SubsystemLayerMeta]
    presets: list[PresetSummary]


class GraphValidationRequest(StrictModel):
    nodes: list[MetroNodeModel] = Field(min_length=1)
    edges: list[DependencyEdgeModel] = Field(default_factory=list)


class GraphValidationResponse(SyntheticResponseBase):
    is_valid_dag: bool
    node_count: int
    edge_count: int
    topological_order: list[str]
    cycle_node_ids: list[str]
    dangling_edge_ids: list[str]
    duplicate_node_ids: list[str]
    duplicate_edge_ids: list[str]
