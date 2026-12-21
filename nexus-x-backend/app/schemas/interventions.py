from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field, field_validator

from app.core.config import settings
from app.schemas.graph import (
    AggregatorMode,
    ExposureMode,
    MetroGraphModel,
    NodeConditionInput,
    StrictModel,
    SyntheticResponseBase,
)

InterventionMethod = Literal["deterministic", "monte_carlo_paired"]


class InterventionRankRequest(StrictModel):
    preset_id: str | None = None
    conditions: dict[str, NodeConditionInput] | None = None
    graph: MetroGraphModel | None = None
    action_ids: list[str] | None = None
    effort_overrides: dict[str, float] | None = Field(
        default=None,
        description="Optional positive effort overrides Effort(a) > 0.",
    )
    exposure_mode: ExposureMode = "pdf_single_hop"
    aggregator_mode: AggregatorMode = "weighted_mean"
    method: InterventionMethod = "deterministic"
    trials: int = Field(default=1000, ge=settings.min_trials, le=settings.max_trials)
    seed: int = Field(default=20261222, ge=0, le=2**32 - 1)
    threshold_tau: float = Field(default=0.55, ge=0.0, le=1.0)

    @field_validator("effort_overrides")
    @classmethod
    def validate_positive_efforts(cls, value: dict[str, float] | None) -> dict[str, float] | None:
        if value is None:
            return None
        for action_id, effort in value.items():
            if effort <= 0.0:
                raise ValueError(f"Effort override for '{action_id}' must be > 0, got {effort}.")
        return value


class InterventionRankingItemModel(BaseModel):
    action_id: str
    title: str
    target_type: Literal["node", "edge", "composite"]
    effort: float
    exposure_before: float
    exposure_after: float
    exposure_reduction: float
    priority_score: float
    method: InterventionMethod
    caveat: str


class InterventionRankResponse(SyntheticResponseBase):
    network_id: str
    preset_id: str | None
    exposure_mode: ExposureMode
    aggregator_mode: AggregatorMode
    method: InterventionMethod
    rankings: list[InterventionRankingItemModel]
