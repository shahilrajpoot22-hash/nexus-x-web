import type { AggregatorMode, ExposureMode, MetroGraph, NodeCondition } from '../../types/graph'
import type {
  GraphExposureSummary,
  NodeExposureResult,
  ParentContribution,
} from '../../types/simulation'
import { TOP_LEVEL_OPS_NODE_ID } from '../../data/synthMetro16'
import { buildAdjacencyIndex, validateDag } from './graph'
import { clampUnit } from './prng'

const RANK_EPSILON = 1e-12

/**
 * Compute scalar system exposure S_k using the selected documented aggregator.
 */
export function aggregateSystemExposure(
  graph: MetroGraph,
  exposures: Record<string, number>,
  aggregator: AggregatorMode,
): number {
  if (graph.nodes.length === 0) return 0

  if (aggregator === 'peak_node') {
    let peak = 0
    for (const node of graph.nodes) {
      const value = clampUnit(exposures[node.id] ?? 0)
      if (value > peak) peak = value
    }
    return peak
  }

  if (aggregator === 'top_level_ops') {
    if (TOP_LEVEL_OPS_NODE_ID in exposures) {
      return clampUnit(exposures[TOP_LEVEL_OPS_NODE_ID])
    }
    // Fallback to highest-layer node deterministically if custom graph removes OPS-03
    const sorted = [...graph.nodes].sort((a, b) => b.layer - a.layer || a.id.localeCompare(b.id))
    return clampUnit(exposures[sorted[0].id] ?? 0)
  }

  // Default: Weighted Criticality Mean
  let weightedSum = 0
  let weightTotal = 0
  for (const node of graph.nodes) {
    const c = Number.isFinite(node.criticalityWeight) && node.criticalityWeight > 0 ? node.criticalityWeight : 1
    weightedSum += c * clampUnit(exposures[node.id] ?? 0)
    weightTotal += c
  }

  return weightTotal > 0 ? clampUnit(weightedSum / weightTotal) : 0
}

/**
 * Noisy-OR helper: 1 - prod_k (1 - term_k), clamped safely to [0, 1].
 */
export function computeNoisyOr(terms: number[]): number {
  if (terms.length === 0) return 0
  let survival = 1
  for (const raw of terms) {
    const t = clampUnit(raw)
    survival *= 1 - t
  }
  return clampUnit(1 - survival)
}

/**
 * Compute node-level incoming exposure E_j, combined exposure R_j, baseline/NEXUS-X
 * rankings, and exact leave-one-out marginal contributions C_{i -> j}.
 *
 * Modes:
 * - 'pdf_single_hop' (DEFAULT): Exact match to submission PDF §3.C:
 *     E_j = 1 - prod_{i in Parents(j)} (1 - w_ij * x_i)
 *     R_j = 1 - (1 - x_j) * (1 - E_j)
 * - 'cascade_extension' (OPTIONAL): Prototype multi-hop extension propagating R_i
 *   along topological order in place of x_i.
 */
export function computeGraphExposureFromScores(
  graph: MetroGraph,
  localScores: Record<string, number>,
  mode: ExposureMode = 'pdf_single_hop',
  aggregator: AggregatorMode = 'weighted_mean',
): GraphExposureSummary {
  const { nodeMap, incoming } = buildAdjacencyIndex(graph)
  const dag = validateDag(graph)

  if (!dag.isValidDag && mode === 'cascade_extension') {
    throw new Error(
      `Multi-Hop Cascade Extension requires a valid DAG. Detected issues: cycles=[${dag.cycleNodeIds.join(', ')}], dangling=${dag.danglingEdges.length}, duplicateEdges=${dag.duplicateEdgeIds.length}`,
    )
  }

  const evalOrder =
    dag.topologicalOrder.length === graph.nodes.length
      ? dag.topologicalOrder
      : graph.nodes.map((n) => n.id).sort()

  const clampedLocal: Record<string, number> = {}
  for (const node of graph.nodes) {
    clampedLocal[node.id] = clampUnit(localScores[node.id] ?? 0)
  }

  const incomingMap: Record<string, number> = {}
  const combinedMap: Record<string, number> = {}
  const contribMap: Record<string, ParentContribution[]> = {}

  for (const nodeId of evalOrder) {
    const parentEdges = incoming.get(nodeId) ?? []
    const terms = parentEdges.map((edge) => {
      const w = clampUnit(edge.weight)
      const upstream =
        mode === 'cascade_extension'
          ? (combinedMap[edge.source] ?? clampedLocal[edge.source] ?? 0)
          : (clampedLocal[edge.source] ?? 0)
      return {
        edge,
        weight: w,
        upstream: clampUnit(upstream),
        product: clampUnit(w * clampUnit(upstream)),
      }
    })

    const ej = computeNoisyOr(terms.map((t) => t.product))
    const xj = clampedLocal[nodeId]
    const rj = clampUnit(1 - (1 - xj) * (1 - ej))

    incomingMap[nodeId] = ej
    combinedMap[nodeId] = rj

    // Exact leave-one-out contribution without division (safe when a term == 1)
    const contributions: ParentContribution[] = terms
      .map((term, idx) => {
        let survivalWithout = 1
        for (let k = 0; k < terms.length; k++) {
          if (k === idx) continue
          survivalWithout *= 1 - terms[k].product
        }
        const ejWithout = clampUnit(1 - survivalWithout)
        const marginal = clampUnit(ej - ejWithout)
        return {
          edgeId: term.edge.id,
          sourceId: term.edge.source,
          sourceLabel: nodeMap.get(term.edge.source)?.label ?? term.edge.source,
          weight: term.weight,
          effectiveUpstream: term.upstream,
          marginalContribution: marginal,
        }
      })
      .sort(
        (a, b) =>
          b.marginalContribution - a.marginalContribution || a.sourceId.localeCompare(b.sourceId),
      )

    contribMap[nodeId] = contributions
  }

  // Deterministic ranking comparator: descending score, tie-break by nodeId
  const baselineSorted = graph.nodes
    .map((n) => n.id)
    .sort((a, b) => {
      const diff = clampedLocal[b] - clampedLocal[a]
      if (Math.abs(diff) > RANK_EPSILON) return diff
      return a.localeCompare(b)
    })

  const nexusSorted = graph.nodes
    .map((n) => n.id)
    .sort((a, b) => {
      const diff = combinedMap[b] - combinedMap[a]
      if (Math.abs(diff) > RANK_EPSILON) return diff
      return a.localeCompare(b)
    })

  const baselineRankById: Record<string, number> = {}
  const nexusRankById: Record<string, number> = {}
  baselineSorted.forEach((id, idx) => {
    baselineRankById[id] = idx + 1
  })
  nexusSorted.forEach((id, idx) => {
    nexusRankById[id] = idx + 1
  })

  const nodes: Record<string, NodeExposureResult> = {}
  for (const node of graph.nodes) {
    const bRank = baselineRankById[node.id]
    const nRank = nexusRankById[node.id]
    nodes[node.id] = {
      nodeId: node.id,
      localScore: clampedLocal[node.id],
      incomingExposure: incomingMap[node.id],
      combinedExposure: combinedMap[node.id],
      baselineRank: bRank,
      nexusRank: nRank,
      rankShift: bRank - nRank,
      contributions: contribMap[node.id],
    }
  }

  return {
    mode,
    aggregator,
    systemExposure: aggregateSystemExposure(graph, combinedMap, aggregator),
    nodes,
    orderedByNexus: nexusSorted.map((id) => nodes[id]),
    orderedByBaseline: baselineSorted.map((id) => nodes[id]),
  }
}

/**
 * Convenience wrapper operating directly on a Record<nodeId, NodeCondition>.
 */
export function computeGraphExposure(
  graph: MetroGraph,
  conditions: Record<string, NodeCondition>,
  mode: ExposureMode = 'pdf_single_hop',
  aggregator: AggregatorMode = 'weighted_mean',
): GraphExposureSummary {
  const localScores: Record<string, number> = {}
  for (const node of graph.nodes) {
    localScores[node.id] = clampUnit(conditions[node.id]?.score ?? 0)
  }
  return computeGraphExposureFromScores(graph, localScores, mode, aggregator)
}
