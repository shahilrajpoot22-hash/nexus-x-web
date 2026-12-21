import type { AggregatorMode, ExposureMode, NodeCondition } from './graph'

export interface ScenarioPreset {
  id: string
  name: string
  shortName: string
  tagline: string
  description: string
  /** True for scenarios specifically crafted to illustrate hidden interacting moderate faults */
  isPlantedInteraction: boolean
  /** Target downstream node IDs expected to rise under dependency-aware scoring */
  plantedTargetNodeIds: string[]
  /** Marks the illustrative hypothetical scenario described on PDF page 2 */
  isPdfHypothetical?: boolean
  conditions: Record<string, NodeCondition>
}

export interface InterventionAction {
  id: string
  title: string
  description: string
  targetType: 'node' | 'edge' | 'composite'
  /** Hypothetical synthetic effort cost Effort(a) > 0 (1–10 normalised scale) */
  effort: number
  /** Node condition multipliers or overrides applied when testing the hypothetical action */
  nodeAdjustments?: Record<string, { scoreMultiplier?: number; scoreCap?: number; probMultiplier?: number }>
  /** Edge weight multipliers applied when verifying a dependency/redundancy */
  edgeAdjustments?: Record<string, { weightMultiplier?: number }>
  caveat: string
}

export interface ModelConfig {
  exposureMode: ExposureMode
  aggregatorMode: AggregatorMode
  /** Monte Carlo exceedance threshold tau in [0, 1] */
  thresholdTau: number
  /** Monte Carlo trial count N */
  trialCount: number
  /** Deterministic PRNG seed for reproducibility */
  seed: number
}
