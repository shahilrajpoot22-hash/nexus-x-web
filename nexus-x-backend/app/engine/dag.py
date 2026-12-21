from __future__ import annotations

from dataclasses import dataclass

import networkx as nx

from app.schemas.graph import DependencyEdgeModel, MetroGraphModel, MetroNodeModel


@dataclass(frozen=True)
class DagValidationResult:
    is_valid_dag: bool
    node_count: int
    edge_count: int
    topological_order: list[str]
    cycle_node_ids: list[str]
    dangling_edge_ids: list[str]
    duplicate_node_ids: list[str]
    duplicate_edge_ids: list[str]


def build_nx_digraph(
    nodes: list[MetroNodeModel],
    edges: list[DependencyEdgeModel],
) -> nx.DiGraph:
    """Construct a NetworkX DiGraph preserving valid node and edge metadata."""
    dg = nx.DiGraph()
    node_ids: set[str] = set()
    for node in nodes:
        if node.id not in node_ids:
            node_ids.add(node.id)
            dg.add_node(node.id, layer=node.layer, criticality_weight=node.criticality_weight)
    for edge in edges:
        if edge.source in node_ids and edge.target in node_ids:
            dg.add_edge(edge.source, edge.target, id=edge.id, weight=edge.weight)
    return dg


def validate_dag(
    nodes: list[MetroNodeModel],
    edges: list[DependencyEdgeModel],
) -> DagValidationResult:
    """Validate nodes, edges, duplicates, dangling links, and DAG acyclicity using NetworkX."""
    seen_node_ids: set[str] = set()
    duplicate_node_ids: list[str] = []
    for node in nodes:
        if node.id in seen_node_ids:
            if node.id not in duplicate_node_ids:
                duplicate_node_ids.append(node.id)
        else:
            seen_node_ids.add(node.id)

    seen_edge_ids: set[str] = set()
    duplicate_edge_ids: list[str] = []
    dangling_edge_ids: list[str] = []
    for edge in edges:
        if edge.id in seen_edge_ids:
            if edge.id not in duplicate_edge_ids:
                duplicate_edge_ids.append(edge.id)
        else:
            seen_edge_ids.add(edge.id)
        if edge.source not in seen_node_ids or edge.target not in seen_node_ids:
            dangling_edge_ids.append(edge.id)

    dg = build_nx_digraph(nodes, edges)

    if nx.is_directed_acyclic_graph(dg):
        # Match TypeScript Kahn lexicographical topological ordering deterministically
        topological_order = list(nx.lexicographical_topological_sort(dg))
        cycle_node_ids: list[str] = []
    else:
        topological_order = []
        # Collect every node participating in any directed cycle or self-loop
        cycle_nodes: set[str] = set()
        for cycle in nx.simple_cycles(dg):
            cycle_nodes.update(cycle)
        cycle_node_ids = sorted(cycle_nodes)

    is_valid = (
        len(cycle_node_ids) == 0
        and len(dangling_edge_ids) == 0
        and len(duplicate_node_ids) == 0
        and len(duplicate_edge_ids) == 0
    )

    return DagValidationResult(
        is_valid_dag=is_valid,
        node_count=len(nodes),
        edge_count=len(edges),
        topological_order=topological_order,
        cycle_node_ids=cycle_node_ids,
        dangling_edge_ids=dangling_edge_ids,
        duplicate_node_ids=duplicate_node_ids,
        duplicate_edge_ids=duplicate_edge_ids,
    )


def get_upstream_cone(graph: MetroGraphModel, target_node_id: str) -> set[str]:
    dg = build_nx_digraph(graph.nodes, graph.edges)
    if target_node_id not in dg:
        return set()
    return set(nx.ancestors(dg, target_node_id)) | {target_node_id}


def get_downstream_cone(graph: MetroGraphModel, source_node_id: str) -> set[str]:
    dg = build_nx_digraph(graph.nodes, graph.edges)
    if source_node_id not in dg:
        return set()
    return set(nx.descendants(dg, source_node_id)) | {source_node_id}
