import type {
  AggregatorMode,
  ComponentState,
  ExposureMode,
  MetroGraph,
  NodeCondition,
} from '../../types/graph'
import type { MonteCarloResult } from '../../types/simulation'
import { computeGraphExposureFromScores } from './exposure'
import { clampUnit, createSeededRng, normalizeDistribution, sampleRange } from './prng'

export interface StateScoreRanges {
  normal: [number, number]
  degraded: [number, number]
  failed: [number, number]
}

/**
 * Transparent synthetic mapping from discrete sampled state to continuous condition score x_i^(k).
 * Documented in PRD.md §3.5.
 */
export const DEFAULT_STATE_SCORE_RANGES: StateScoreRanges = {
  normal: [0.0, 0.15],
  degraded: [0.35, 0.65],
  failed: [0.85, 1.0],
}

export interface MonteCarloOptions {
  trials: number
  seed: number
  thresholdTau: number
  exposureMode: ExposureMode
  aggregatorMode: AggregatorMode
  stateRanges?: StateScoreRanges
  histogramBins?: number
  maxConvergencePoints?: number
}

export function sampleDiscreteState(
  rng: () => number,
  distribution: { normal: number; degraded: number; failed: number },
): ComponentState {
  const norm = normalizeDistribution(distribution)
  const u = rng()
  if (u < norm.normal) return 'normal'
  if (u < norm.normal + norm.degraded) return 'degraded'
  return 'failed'
}

export function computePercentile(sortedValues: number[], percentile: number): number {
  if (sortedValues.length === 0) return 0
  if (sortedValues.length === 1) return sortedValues[0]
  const p = clampUnit(percentile)
  const idx = p * (sortedValues.length - 1)
  const lo = Math.floor(idx)
  const hi = Math.ceil(idx)
  if (lo === hi) return sortedValues[lo]
  const weight = idx - lo
  return sortedValues[lo] * (1 - weight) + sortedValues[hi] * weight
}

/**
 * Seeded Monte Carlo Simulation Engine (PDF Section 3.E):
 *   Mean exposure = (1/N) * sum_{k=1..N} S_k
 *   Estimated exceedance probability = count(S_k >= tau) / N
 *
 * Uses Mulberry32 seeded PRNG for 100% deterministic reproducibility and records
 * real wall-clock execution time via performance.now().
 */
export function runMonteCarloSimulation(
  graph: MetroGraph,
  conditions: Record<string, NodeCondition>,
  options: MonteCarloOptions,
): MonteCarloResult {
  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now()
  const trials = Math.max(10, Math.min(50000, Math.floor(options.trials)))
  const thresholdTau = clampUnit(options.thresholdTau)
  const ranges = options.stateRanges ?? DEFAULT_STATE_SCORE_RANGES
  const binCount = Math.max(5, Math.min(40, Math.floor(options.histogramBins ?? 20)))
  const maxConvPoints = Math.max(10, Math.floor(options.maxConvergencePoints ?? 60))

  const rng = createSeededRng(options.seed)

  // Pre-normalize distributions once outside hot loop
  const preppedNodes = graph.nodes.map((node) => {
    const cond = conditions[node.id]
    const dist = cond?.distribution ?? { normal: 0.9, degraded: 0.08, failed: 0.02 }
    return {
      id: node.id,
      dist: normalizeDistribution(dist),
    }
  })

  const samples = new Array<number>(trials)
  let runningSum = 0
  let exceedanceCount = 0

  const convStep = Math.max(1, Math.floor(trials / maxConvPoints))
  const convergence: Array<{ trial: number; runningMean: number }> = []

  const binCounts = new Array<number>(binCount).fill(0)

  for (let k = 0; k < trials; k++) {
    const sampledScores: Record<string, number> = {}
    for (let i = 0; i < preppedNodes.length; i++) {
      const node = preppedNodes[i]
      const state = sampleDiscreteState(rng, node.dist)
      const [lo, hi] = ranges[state]
      sampledScores[node.id] = sampleRange(rng, lo, hi)
    }

    const summary = computeGraphExposureFromScores(
      graph,
      sampledScores,
      options.exposureMode,
      options.aggregatorMode,
    )
    const sk = summary.systemExposure
    samples[k] = sk
    runningSum += sk

    if (sk >= thresholdTau) {
      exceedanceCount++
    }

    const binIdx = Math.min(binCount - 1, Math.floor(sk * binCount))
    binCounts[binIdx]++

    if ((k + 1) % convStep === 0 || k === trials - 1) {
      convergence.push({
        trial: k + 1,
        runningMean: runningSum / (k + 1),
      })
    }
  }

  const meanExposure = runningSum / trials

  let sqDiffSum = 0
  for (let k = 0; k < trials; k++) {
    const d = samples[k] - meanExposure
    sqDiffSum += d * d
  }
  const stdDev = trials > 1 ? Math.sqrt(sqDiffSum / (trials - 1)) : 0

  const sorted = [...samples].sort((a, b) => a - b)

  const histogram = binCounts.map((count, idx) => {
    const binStart = idx / binCount
    const binEnd = (idx + 1) / binCount
    return {
      binStart,
      binEnd,
      label: `${binStart.toFixed(2)}`,
      count,
      exceedsTau: binEnd > thresholdTau,
    }
  })

  const endedAt = typeof performance !== 'undefined' ? performance.now() : Date.now()

  return {
    trials,
    seed: options.seed,
    thresholdTau,
    aggregator: options.aggregatorMode,
    exposureMode: options.exposureMode,
    meanExposure,
    stdDev,
    exceedanceCount,
    exceedanceProbability: exceedanceCount / trials,
    percentiles: {
      p5: computePercentile(sorted, 0.05),
      p50: computePercentile(sorted, 0.50),
      p90: computePercentile(sorted, 0.90),
      p95: computePercentile(sorted, 0.95),
    },
    samples,
    convergence,
    histogram,
    runtimeMs: Math.max(0, endedAt - startedAt),
  }
}
