from __future__ import annotations

from fastapi import APIRouter

from app.data.repository import load_repository
from app.engine.dag import validate_dag
from app.schemas.graph import (
    GraphResponse,
    GraphValidationRequest,
    GraphValidationResponse,
)

router = APIRouter(prefix="/graph", tags=["Graph"])


@router.get("", response_model=GraphResponse, summary="Fetch SYNTH-METRO-16 and presets")
def get_graph() -> GraphResponse:
    repo = load_repository()
    return GraphResponse(
        network_id=repo.network_id,
        top_level_ops_node_id=repo.top_level_ops_node_id,
        graph=repo.graph,
        subsystems=repo.subsystems,
        presets=repo.presets,
    )


@router.post(
    "/validate",
    response_model=GraphValidationResponse,
    summary="Validate DAG structure and detect cycles via NetworkX",
)
def validate_graph_endpoint(payload: GraphValidationRequest) -> GraphValidationResponse:
    result = validate_dag(payload.nodes, payload.edges)
    return GraphValidationResponse(
        is_valid_dag=result.is_valid_dag,
        node_count=result.node_count,
        edge_count=result.edge_count,
        topological_order=result.topological_order,
        cycle_node_ids=result.cycle_node_ids,
        dangling_edge_ids=result.dangling_edge_ids,
        duplicate_node_ids=result.duplicate_node_ids,
        duplicate_edge_ids=result.duplicate_edge_ids,
    )
