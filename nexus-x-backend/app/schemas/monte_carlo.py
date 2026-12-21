from __future__ import annotations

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


class StateScoreRangesModel(StrictModel):
    normal: tuple[float, float] = (0.0, 0.15)
    degraded: tuple[float, float] = (0.35, 0.65)
    failed: tuple[float, float] = (0.85, 1.0)

    @field_validator("normal", "degraded", "failed")
    @classmethod
    def validate_range(cls, value: tuple[float, float]) -> tuple[float, float]:
        lo, hi = value
        if not (0.0 <= lo <= 1.0 and 0.0 <= hi <= 1.0):
            raise ValueError(f"State score range endpoints must be in [0, 1], got {value}.")
        return (lo, hi)


class MonteCarloRequest(StrictModel):
    preset_id: str | None = None
    conditions: dict[str, NodeConditionInput] | None = None
    graph: MetroGraphModel | None = None
    trials: int = Field(default=2000, ge=settings.min_trials, le=settings.max_trials)
    seed: int = Field(default=20261222, ge=0, le=2**32 - 1)
    threshold_tau: float = Field(default=0.55, ge=0.0, le=1.0)
    exposure_mode: ExposureMode = "pdf_single_hop"
    aggregator_mode: AggregatorMode = "weighted_mean"
    histogram_bins: int = Field(default=20, ge=5, le=40)
    max_convergence_points: int = Field(default=60, ge=10, le=200)
    state_ranges: StateScoreRangesModel | None = None


class PercentilesModel(BaseModel):
    p5: float
    p50: float
    p90: float
    p95: float


class HistogramBinModel(BaseModel):
    bin_start: float
    bin_end: float
    label: str
    count: int
    exceeds_tau: bool


class ConvergencePointModel(BaseModel):
    trial: int
    running_mean: float


class MonteCarloResponse(SyntheticResponseBase):
    network_id: str
    prng: str = "numpy.random.PCG64"
    trials: int
    seed: int
    threshold_tau: float
    exposure_mode: ExposureMode
    aggregator_mode: AggregatorMode
    mean_exposure: float
    std_dev: float
    exceedance_count: int
    exceedance_probability: float
    percentiles: PercentilesModel
    histogram: list[HistogramBinModel]
    convergence: list[ConvergencePointModel]
    runtime_ms: float
