import type { DependencyEdge, MetroGraph, MetroNode } from '../../types/graph'

export interface DagValidationResult {
  isValidDag: boolean
  topologicalOrder: string[]
  cycleNodeIds: string[]
  danglingEdges: DependencyEdge[]
  duplicateEdgeIds: string[]
}

export interface AdjacencyIndex {
  nodeMap: Map<string, MetroNode>
  incoming: Map<string, DependencyEdge[]>
  outgoing: Map<string, DependencyEdge[]>
}

export function buildAdjacencyIndex(graph: MetroGraph): AdjacencyIndex {
  const nodeMap = new Map<string, MetroNode>()
  const incoming = new Map<string, DependencyEdge[]>()
  const outgoing = new Map<string, DependencyEdge[]>()

  for (const node of graph.nodes) {
    nodeMap.set(node.id, node)
    incoming.set(node.id, [])
    outgoing.set(node.id, [])
  }

  for (const edge of graph.edges) {
    if (!nodeMap.has(edge.source) || !nodeMap.has(edge.target)) continue
    incoming.get(edge.target)!.push(edge)
    outgoing.get(edge.source)!.push(edge)
  }

  return { nodeMap, incoming, outgoing }
}

/**
 * Validate graph integrity and compute deterministic topological order using Kahn's algorithm.
 */
export function validateDag(graph: MetroGraph): DagValidationResult {
  const nodeIds = new Set(graph.nodes.map((n) => n.id))
  const seenEdgeIds = new Set<string>()
  const duplicateEdgeIds: string[] = []
  const danglingEdges: DependencyEdge[] = []

  const inDegree = new Map<string, number>()
  const outgoing = new Map<string, string[]>()

  for (const id of nodeIds) {
    inDegree.set(id, 0)
    outgoing.set(id, [])
  }

  for (const edge of graph.edges) {
    if (seenEdgeIds.has(edge.id)) {
      duplicateEdgeIds.push(edge.id)
    } else {
      seenEdgeIds.add(edge.id)
    }

    if (!nodeIds.has(edge.source) || !nodeIds.has(edge.target)) {
      danglingEdges.push(edge)
      continue
    }

    outgoing.get(edge.source)!.push(edge.target)
    inDegree.set(edge.target, (inDegree.get(edge.target) ?? 0) + 1)
  }

  // Sort initial zero-indegree nodes for deterministic ordering
  const queue = Array.from(nodeIds)
    .filter((id) => (inDegree.get(id) ?? 0) === 0)
    .sort()

  const topologicalOrder: string[] = []

  while (queue.length > 0) {
    const current = queue.shift()!
    topologicalOrder.push(current)

    const neighbors = outgoing.get(current) ?? []
    for (const next of neighbors) {
      const updated = (inDegree.get(next) ?? 0) - 1
      inDegree.set(next, updated)
      if (updated === 0) {
        queue.push(next)
        queue.sort()
      }
    }
  }

  const orderedSet = new Set(topologicalOrder)
  const cycleNodeIds = Array.from(nodeIds)
    .filter((id) => !orderedSet.has(id))
    .sort()

  return {
    isValidDag: cycleNodeIds.length === 0 && danglingEdges.length === 0 && duplicateEdgeIds.length === 0,
    topologicalOrder,
    cycleNodeIds,
    danglingEdges,
    duplicateEdgeIds,
  }
}

/**
 * Returns true if adding edge (source -> target) would introduce a directed cycle (including self-loop).
 */
export function wouldCreateCycle(graph: MetroGraph, source: string, target: string): boolean {
  if (source === target) return true
  const { outgoing } = buildAdjacencyIndex(graph)
  const visited = new Set<string>()
  const stack = [target]

  while (stack.length > 0) {
    const current = stack.pop()!
    if (current === source) return true
    if (visited.has(current)) continue
    visited.add(current)

    for (const edge of outgoing.get(current) ?? []) {
      stack.push(edge.target)
    }
  }

  return false
}

/**
 * Return all upstream ancestor node IDs and edge IDs feeding into targetNodeId (inclusive optional).
 */
export function getUpstreamCone(
  graph: MetroGraph,
  targetNodeId: string,
): { nodeIds: Set<string>; edgeIds: Set<string> } {
  const { incoming } = buildAdjacencyIndex(graph)
  const nodeIds = new Set<string>()
  const edgeIds = new Set<string>()
  const stack = [targetNodeId]

  while (stack.length > 0) {
    const current = stack.pop()!
    if (nodeIds.has(current)) continue
    nodeIds.add(current)

    for (const edge of incoming.get(current) ?? []) {
      edgeIds.add(edge.id)
      if (!nodeIds.has(edge.source)) {
        stack.push(edge.source)
      }
    }
  }

  return { nodeIds, edgeIds }
}

/**
 * Return all downstream descendant node IDs and edge IDs affected by sourceNodeId.
 */
export function getDownstreamCone(
  graph: MetroGraph,
  sourceNodeId: string,
): { nodeIds: Set<string>; edgeIds: Set<string> } {
  const { outgoing } = buildAdjacencyIndex(graph)
  const nodeIds = new Set<string>()
  const edgeIds = new Set<string>()
  const stack = [sourceNodeId]

  while (stack.length > 0) {
    const current = stack.pop()!
    if (nodeIds.has(current)) continue
    nodeIds.add(current)

    for (const edge of outgoing.get(current) ?? []) {
      edgeIds.add(edge.id)
      if (!nodeIds.has(edge.target)) {
        stack.push(edge.target)
      }
    }
  }

  return { nodeIds, edgeIds }
}
