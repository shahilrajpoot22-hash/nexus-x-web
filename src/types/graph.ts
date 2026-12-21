export type SubsystemId =
  | 'power'
  | 'communications'
  | 'station'
  | 'signalling'
  | 'operations'

export type ProvenanceTag = 'synthetic_default' | 'user_assumption' | 'verified_input_disabled'

export type ComponentState = 'normal' | 'degraded' | 'failed'

export type ExposureMode = 'pdf_single_hop' | 'cascade_extension'

export type AggregatorMode = 'weighted_mean' | 'peak_node' | 'top_level_ops'

export interface Vec3 {
  x: number
  y: number
  z: number
}

export interface MetroNode {
  id: string
  label: string
  shortLabel: string
  subsystem: SubsystemId
  layer: 1 | 2 | 3 | 4 | 5
  position: Vec3
  /** Synthetic criticality weight c_j > 0 for Weighted Criticality Mean aggregator S_k */
  criticalityWeight: number
  /** Human-readable description of the node's role in the synthetic network */
  description: string
  provenance: ProvenanceTag
}

export interface DependencyEdge {
  id: string
  /** Upstream component i */
  source: string
  /** Downstream dependent function j */
  target: string
  /** Assumed dependency strength w_ij in [0, 1] (scenario parameter, not measured data) */
  weight: number
  rationale: string
  provenance: ProvenanceTag
}

export interface NodeStateDistribution {
  normal: number
  degraded: number
  failed: number
}

export interface NodeCondition {
  /** Local degradation score x_i in [0, 1], where 0 = no degradation, 1 = severe */
  score: number
  /** Assumed probability p_i of a degraded/failed state (optional shorthand) */
  degradedProbability: number
  /** Discrete state distribution summing to 1.0 for Monte Carlo & Bayesian sampling */
  distribution: NodeStateDistribution
  provenance: ProvenanceTag
}

export interface MetroGraph {
  id: string
  name: string
  description: string
  nodes: MetroNode[]
  edges: DependencyEdge[]
}
