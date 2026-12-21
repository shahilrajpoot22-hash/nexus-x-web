import type { AggregatorMode, ExposureMode, MetroGraph, NodeCondition } from '../../types/graph'
import type { InterventionAction } from '../../types/scenario'
import type { InterventionRankingResult } from '../../types/simulation'
import { computeGraphExposure } from './exposure'
import { runMonteCarloSimulation } from './monteCarlo'
import { clampUnit, normalizeDistribution } from './prng'

export interface AppliedIntervention {
  graph: MetroGraph
  conditions: Record<string, NodeCondition>
}

/**
 * Apply a hypothetical intervention action immutably to a cloned graph and condition set.
 */
export function applyInterventionAction(
  graph: MetroGraph,
  conditions: Record<string, NodeCondition>,
  action: InterventionAction,
): AppliedIntervention {
  const nextEdges = graph.edges.map((edge) => {
    const adj = action.edgeAdjustments?.[edge.id]
    if (!adj) return { ...edge }
    const mult = adj.weightMultiplier ?? 1
    return {
      ...edge,
      weight: clampUnit(edge.weight * mult),
      provenance: 'user_assumption' as const,
    }
  })

  const nextConditions: Record<string, NodeCondition> = {}
  for (const node of graph.nodes) {
    const base = conditions[node.id]
    const adj = action.nodeAdjustments?.[node.id]
    if (!base) continue

    if (!adj) {
      nextConditions[node.id] = {
        ...base,
        distribution: { ...base.distribution },
      }
      continue
    }

    const scoreMult = adj.scoreMultiplier ?? 1
    let nextScore = clampUnit(base.score * scoreMult)
    if (adj.scoreCap !== undefined) {
      nextScore = Math.min(nextScore, clampUnit(adj.scoreCap))
    }

    const probMult = adj.probMultiplier ?? 1
    const baseDist = normalizeDistribution(base.distribution)
    const nextDegraded = clampUnit(baseDist.degraded * probMult)
    const nextFailed = clampUnit(baseDist.failed * probMult)
    const nextNormal = Math.max(0.01, 1 - nextDegraded - nextFailed)
    const normalized = normalizeDistribution({
      normal: nextNormal,
      degraded: nextDegraded,
      failed: nextFailed,
    })

    nextConditions[node.id] = {
      score: nextScore,
      degradedProbability: clampUnit(normalized.degraded + normalized.failed),
      distribution: normalized,
      provenance: 'user_assumption',
    }
  }

  return {
    graph: {
      ...graph,
      edges: nextEdges,
    },
    conditions: nextConditions,
  }
}

export interface RankInterventionsOptions {
  exposureMode: ExposureMode
  aggregatorMode: AggregatorMode
  method?: 'deterministic' | 'monte_carlo_paired'
  trials?: number
  seed?: number
  thresholdTau?: number
  effortOverrides?: Record<string, number>
}

/**
 * Rank hypothetical candidate inspection/verification actions (PDF Section 3.F):
 *   Priority(a) = [E(S_before) - E(S_after action a)] / Effort(a)
 *
 * Uses common random numbers (same PRNG seed) in 'monte_carlo_paired' mode to reduce
 * variance when comparing before vs. after expected exposures.
 */
export function rankInterventions(
  graph: MetroGraph,
  conditions: Record<string, NodeCondition>,
  actions: InterventionAction[],
  options: RankInterventionsOptions,
): InterventionRankingResult[] {
  const method = options.method ?? 'deterministic'
  const seed = options.seed ?? 20261222
  const trials = options.trials ?? 1000
  const thresholdTau = options.thresholdTau ?? 0.55

  const exposureBefore =
    method === 'monte_carlo_paired'
      ? runMonteCarloSimulation(graph, conditions, {
          trials,
          seed,
          thresholdTau,
          exposureMode: options.exposureMode,
          aggregatorMode: options.aggregatorMode,
        }).meanExposure
      : computeGraphExposure(graph, conditions, options.exposureMode, options.aggregatorMode)
          .systemExposure

  const results: InterventionRankingResult[] = actions.map((action) => {
    const rawEffort = options.effortOverrides?.[action.id] ?? action.effort
    const effort = Number.isFinite(rawEffort) && rawEffort > 0 ? rawEffort : 1.0

    const modified = applyInterventionAction(graph, conditions, action)

    const exposureAfter =
      method === 'monte_carlo_paired'
        ? runMonteCarloSimulation(modified.graph, modified.conditions, {
            trials,
            seed,
            thresholdTau,
            exposureMode: options.exposureMode,
            aggregatorMode: options.aggregatorMode,
          }).meanExposure
        : computeGraphExposure(
            modified.graph,
            modified.conditions,
            options.exposureMode,
            options.aggregatorMode,
          ).systemExposure

    const exposureReduction = exposureBefore - exposureAfter
    const priorityScore = exposureReduction / effort

    return {
      actionId: action.id,
      title: action.title,
      effort,
      exposureBefore,
      exposureAfter,
      exposureReduction,
      priorityScore,
      method,
    }
  })

  return results.sort(
    (a, b) => b.priorityScore - a.priorityScore || a.actionId.localeCompare(b.actionId),
  )
}
