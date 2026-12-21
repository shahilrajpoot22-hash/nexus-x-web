from __future__ import annotations

from dataclasses import dataclass, field


SYNTHETIC_PROVENANCE = "synthetic_research_prototype"
SYNTHETIC_DISCLAIMER = (
    "Synthetic assumptions only; not real UPMRC operational data or certified safety predictions."
)


@dataclass(frozen=True)
class Settings:
    app_name: str = "NEXUS-X Research Prototype API"
    app_version: str = "1.0.0"
    api_prefix: str = "/api/v1"
    network_id: str = "SYNTH-METRO-16"
    top_level_ops_node_id: str = "OPS-03"
    cors_origins: tuple[str, ...] = field(
        default_factory=lambda: (
            "http://localhost:5173",
            "http://127.0.0.1:5173",
            "http://localhost:4173",
            "http://127.0.0.1:4173",
        )
    )
    min_trials: int = 10
    max_trials: int = 50_000
    prob_sum_tolerance: float = 1e-6
    rank_epsilon: float = 1e-12


settings = Settings()
