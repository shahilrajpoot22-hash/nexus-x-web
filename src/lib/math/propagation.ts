import type { ExposureMode, MetroGraph } from '../../types/graph'
import type { GraphExposureSummary } from '../../types/simulation'
import { buildAdjacencyIndex, validateDag } from './graph'

export type ConnectionTier = 'normal' | 'affected' | 'propagated'

export interface PropagationSchedule {
  /** Normalized [0, 1] time when node receives/initiates its local or incoming risk wave */
  nodeArrival: Record<string, number>
  /** Normalized [0, 1] window when edge begins & finishes carrying its propagation wave */
  edgeWindow: Record<string, { start: number; end: number }>
  /** 3-tier mathematical classification driven by edge flow = w_ij * effectiveUpstream */
  edgeTier: Record<string, ConnectionTier>
  /** Flow strength w_ij * effectiveUpstream for every edge */
  edgeFlow: Record<string, number>
  /** Topological DAG wave depth (0 = root/source) per node */
  nodeDepth: Record<string, number>
  /** True for nodes acting as active seed sources of elevated exposure in the scenario */
  seedNodeIds: string[]
  /** Maximum depth among active DAG nodes */
  maxDepth: number
}

/**
 * Thresholds mapping mathematical edge flow w_ij * effectiveUpstream into clear visual tiers:
 * - 'normal':     flow < 0.08  (background baseline coupling)
 * - 'affected':   0.08 <= flow < 0.20 (moderate active dependency contribution)
 * - 'propagated': flow >= 0.20 (strong risk-carrying propagation path)
 */
export function classifyConnectionTier(flow: number): ConnectionTier {
  if (flow >= 0.20) return 'propagated'
  if (flow >= 0.08) return 'affected'
  return 'normal'
}

/**
 * Compute a deterministic, dependency-ordered propagation timeline directly from the
 * Phase 1 DAG topology and computed GraphExposureSummary.
 *
 * Guarantees strict causal timing along directed edges:
 *   edge.start >= nodeArrival[edge.source]
 *   edge.end   <= nodeArrival[edge.target]   (whenever target is strictly deeper)
 */
export function computePropagationSchedule(
  graph: MetroGraph,
  summary: GraphExposureSummary,
  exposureMode: ExposureMode,
): PropagationSchedule {
  const { incoming } = buildAdjacencyIndex(graph)
  const dag = validateDag(graph)
  const order =
    dag.topologicalOrder.length === graph.nodes.length
      ? dag.topologicalOrder
      : graph.nodes.map((n) => n.id).sort()

  const nodeDepth: Record<string, number> = {}
  let maxDepth = 0

  // Assign deterministic longest-path depth from roots in topological order
  for (const nodeId of order) {
    const parents = incoming.get(nodeId) ?? []
    if (parents.length === 0) {
      nodeDepth[nodeId] = 0
    } else {
      let best = 0
      for (const edge of parents) {
        const parentDepth = nodeDepth[edge.source] ?? 0
        if (parentDepth + 1 > best) best = parentDepth + 1
      }
      nodeDepth[nodeId] = best
      if (best > maxDepth) maxDepth = best
    }
  }

  // Reserve a small initial flash window [0, 0.08] and final settle window [0.92, 1.0]
  const usableStart = 0.04
  const usableSpan = 0.88
  const stepCount = Math.max(1, maxDepth)

  const nodeArrival: Record<string, number> = {}
  for (const nodeId of order) {
    const d = nodeDepth[nodeId] ?? 0
    nodeArrival[nodeId] = usableStart + (d / stepCount) * usableSpan
  }

  // Identify mathematical seed nodes (locally elevated x_i >= 0.25)
  const seedNodeIds = order.filter((id) => (summary.nodes[id]?.localScore ?? 0) >= 0.25)

  const edgeWindow: Record<string, { start: number; end: number }> = {}
  const edgeTier: Record<string, ConnectionTier> = {}
  const edgeFlow: Record<string, number> = {}

  for (const edge of graph.edges) {
    const srcRes = summary.nodes[edge.source]
    const effUp =
      exposureMode === 'cascade_extension'
        ? (srcRes?.combinedExposure ?? 0)
        : (srcRes?.localScore ?? 0)
    const flow = edge.weight * effUp
    edgeFlow[edge.id] = flow
    edgeTier[edge.id] = classifyConnectionTier(flow)

    const srcTime = nodeArrival[edge.source] ?? 0
    const dstTime = nodeArrival[edge.target] ?? 1
    const start = Math.min(srcTime + 0.015, dstTime)
    const end = Math.max(start + 0.02, dstTime)
    edgeWindow[edge.id] = {
      start: Math.min(0.96, start),
      end: Math.min(0.99, end),
    }
  }

  return {
    nodeArrival,
    edgeWindow,
    edgeTier,
    edgeFlow,
    nodeDepth,
    seedNodeIds,
    maxDepth,
  }
}
