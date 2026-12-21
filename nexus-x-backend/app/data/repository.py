from __future__ import annotations

import json
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any

from app.core.errors import ResourceNotFoundError
from app.schemas.bayesian import (
    BayesianEvidenceNodeInput,
    BayesianSpecInput,
    LikelihoodTriple,
)
from app.schemas.graph import (
    DependencyEdgeModel,
    MetroGraphModel,
    MetroNodeModel,
    NodeConditionInput,
    NodeStateDistribution,
    PresetSummary,
    SubsystemLayerMeta,
    Vec3,
)

BUNDLE_PATH = Path(__file__).with_name("synthetic_bundle.json")


@dataclass(frozen=True)
class InterventionDefinition:
    id: str
    title: str
    description: str
    target_type: str
    effort: float
    node_adjustments: dict[str, dict[str, float]]
    edge_adjustments: dict[str, dict[str, float]]
    caveat: str


@dataclass(frozen=True)
class SyntheticRepository:
    network_id: str
    top_level_ops_node_id: str
    default_preset_id: str
    graph: MetroGraphModel
    subsystems: list[SubsystemLayerMeta]
    presets: list[PresetSummary]
    preset_map: dict[str, PresetSummary]
    bayesian_spec: BayesianSpecInput
    interventions: list[InterventionDefinition]
    intervention_map: dict[str, InterventionDefinition]

    def get_preset(self, preset_id: str | None) -> PresetSummary:
        target_id = preset_id or self.default_preset_id
        preset = self.preset_map.get(target_id)
        if preset is None:
            raise ResourceNotFoundError(
                f"Unknown synthetic scenario preset '{target_id}'.",
                details={"available_presets": sorted(self.preset_map.keys())},
            )
        return preset

    def get_interventions(self, action_ids: list[str] | None) -> list[InterventionDefinition]:
        if not action_ids:
            return list(self.interventions)
        selected: list[InterventionDefinition] = []
        missing: list[str] = []
        for aid in action_ids:
            item = self.intervention_map.get(aid)
            if item is None:
                missing.append(aid)
            else:
                selected.append(item)
        if missing:
            raise ResourceNotFoundError(
                f"Unknown hypothetical intervention action ID(s): {', '.join(missing)}.",
                details={"available_actions": sorted(self.intervention_map.keys())},
            )
        return selected


def _parse_condition(raw: dict[str, Any]) -> NodeConditionInput:
    dist_raw = raw.get("distribution")
    dist = (
        NodeStateDistribution(
            normal=dist_raw["normal"],
            degraded=dist_raw["degraded"],
            failed=dist_raw["failed"],
        )
        if dist_raw
        else None
    )
    return NodeConditionInput(
        score=raw["score"],
        degraded_probability=raw.get("degradedProbability"),
        distribution=dist,
        provenance=raw.get("provenance", "synthetic_default"),
    )


@lru_cache(maxsize=1)
def load_repository() -> SyntheticRepository:
    raw = json.loads(BUNDLE_PATH.read_text(encoding="utf-8"))

    graph_raw = raw["graph"]
    nodes = [
        MetroNodeModel(
            id=n["id"],
            label=n["label"],
            short_label=n["shortLabel"],
            subsystem=n["subsystem"],
            layer=n["layer"],
            position=Vec3(**n["position"]),
            criticality_weight=n["criticalityWeight"],
            description=n.get("description", ""),
            provenance=n.get("provenance", "synthetic_default"),
        )
        for n in graph_raw["nodes"]
    ]
    edges = [
        DependencyEdgeModel(
            id=e["id"],
            source=e["source"],
            target=e["target"],
            weight=e["weight"],
            rationale=e.get("rationale", ""),
            provenance=e.get("provenance", "synthetic_default"),
        )
        for e in graph_raw["edges"]
    ]
    graph = MetroGraphModel(
        id=graph_raw["id"],
        name=graph_raw["name"],
        description=graph_raw.get("description", ""),
        nodes=nodes,
        edges=edges,
    )

    subsystems = [
        SubsystemLayerMeta(
            id=sid,
            label=meta["label"],
            layer=meta["layer"],
            color=meta["color"],
            y=meta["y"],
        )
        for sid, meta in raw["subsystemMeta"].items()
    ]
    subsystems.sort(key=lambda s: s.layer)

    presets = [
        PresetSummary(
            id=p["id"],
            name=p["name"],
            short_name=p["shortName"],
            tagline=p["tagline"],
            description=p["description"],
            is_planted_interaction=bool(p.get("isPlantedInteraction", False)),
            is_pdf_hypothetical=bool(p.get("isPdfHypothetical", False)),
            planted_target_node_ids=list(p.get("plantedTargetNodeIds", [])),
            conditions={nid: _parse_condition(c) for nid, c in p["conditions"].items()},
        )
        for p in raw["presets"]
    ]
    preset_map = {p.id: p for p in presets}

    bn_raw = raw["bayesianSpec"]
    bayesian_spec = BayesianSpecInput(
        id=bn_raw["id"],
        target_event_id=bn_raw["targetEventId"],
        target_event_label=bn_raw["targetEventLabel"],
        description=bn_raw.get("description", ""),
        prior_t=bn_raw["priorT"],
        evidence_nodes=[
            BayesianEvidenceNodeInput(
                node_id=en["nodeId"],
                label=en["label"],
                subsystem_label=en.get("subsystemLabel", ""),
                likelihood_given_t=LikelihoodTriple(**en["likelihoodGivenT"]),
                likelihood_given_not_t=LikelihoodTriple(**en["likelihoodGivenNotT"]),
            )
            for en in bn_raw["evidenceNodes"]
        ],
    )

    interventions = [
        InterventionDefinition(
            id=act["id"],
            title=act["title"],
            description=act["description"],
            target_type=act["targetType"],
            effort=act["effort"],
            node_adjustments=act.get("nodeAdjustments", {}),
            edge_adjustments=act.get("edgeAdjustments", {}),
            caveat=act.get("caveat", ""),
        )
        for act in raw["interventions"]
    ]
    intervention_map = {i.id: i for i in interventions}

    return SyntheticRepository(
        network_id=raw["metadata"]["id"],
        top_level_ops_node_id=raw["topLevelOpsNodeId"],
        default_preset_id=raw["defaultPresetId"],
        graph=graph,
        subsystems=subsystems,
        presets=presets,
        preset_map=preset_map,
        bayesian_spec=bayesian_spec,
        interventions=interventions,
        intervention_map=intervention_map,
    )
