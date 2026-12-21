import type { AggregatorMode, ComponentState, ExposureMode } from './graph'

export interface ParentContribution {
  edgeId: string
  sourceId: string
  sourceLabel: string
  weight: number
  effectiveUpstream: number
  /** Leave-one-out marginal contribution C_{i -> j} to incoming exposure E_j */
  marginalContribution: number
}

export interface NodeExposureResult {
  nodeId: string
  localScore: number
  incomingExposure: number
  combinedExposure: number
  /** Rank under component-only baseline (1 = highest risk) */
  baselineRank: number
  /** Rank under NEXUS-X dependency-aware exposure R_j (1 = highest risk) */
  nexusRank: number
  /** baselineRank - nexusRank (positive means elevated due to upstream interactions) */
  rankShift: number
  contributions: ParentContribution[]
}

export interface GraphExposureSummary {
  mode: ExposureMode
  aggregator: AggregatorMode
  systemExposure: number
  nodes: Record<string, NodeExposureResult>
  orderedByNexus: NodeExposureResult[]
  orderedByBaseline: NodeExposureResult[]
}

export interface BayesianCptEntry {
  evidenceStates: Record<string, ComponentState>
  /** P(T = true | evidence configuration) or likelihood specification */
  pEvidenceGivenT: number
  pEvidenceGivenNotT: number
}

export interface BayesianResult {
  targetEventLabel: string
  priorT: number
  likelihoodGivenT: number
  likelihoodGivenNotT: number
  evidenceProbability: number
  posteriorT: number
  evidence: Record<string, ComponentState>
}

export interface MonteCarloResult {
  trials: number
  seed: number
  thresholdTau: number
  aggregator: AggregatorMode
  exposureMode: ExposureMode
  meanExposure: number
  stdDev: number
  exceedanceCount: number
  exceedanceProbability: number
  percentiles: {
    p5: number
    p50: number
    p90: number
    p95: number
  }
  samples: number[]
  /** Subsampled running mean points for convergence curve rendering */
  convergence: Array<{ trial: number; runningMean: number }>
  histogram: Array<{ binStart: number; binEnd: number; label: string; count: number; exceedsTau: boolean }>
  /** Actual measured wall-clock execution time in milliseconds */
  runtimeMs: number
}

export interface InterventionRankingResult {
  actionId: string
  title: string
  effort: number
  exposureBefore: number
  exposureAfter: number
  exposureReduction: number
  /** Priority(a) = [E(S before) - E(S after action a)] / Effort(a) */
  priorityScore: number
  method: 'deterministic' | 'monte_carlo_paired'
}
