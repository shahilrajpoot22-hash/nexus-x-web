import type { ComponentState } from '../types/graph'

export interface BayesianEvidenceNodeSpec {
  nodeId: string
  label: string
  subsystemLabel: string
  /**
   * Conditional likelihoods P(nodeState | T = true), must sum to 1.0.
   * ILLUSTRATIVE SYNTHETIC VALUES ONLY — not measured operator failure rates.
   */
  likelihoodGivenT: Record<ComponentState, number>
  /**
   * Conditional likelihoods P(nodeState | T = false), must sum to 1.0.
   * ILLUSTRATIVE SYNTHETIC VALUES ONLY — not measured operator failure rates.
   */
  likelihoodGivenNotT: Record<ComponentState, number>
}

export interface BayesianNetworkSpec {
  id: string
  targetEventId: string
  targetEventLabel: string
  description: string
  /** Prior probability P(T) of elevated operational resilience vulnerability (synthetic assumption) */
  priorT: number
  evidenceNodes: BayesianEvidenceNodeSpec[]
}

/**
 * Small illustrative Bayesian subnet matching PDF Section 3.D.
 * Top-level event T represents elevated vulnerability in Train Movement Readiness (OPS-03).
 * Assuming conditional independence of evidence signals given T (Naive Bayes factorization),
 * every likelihood table sums strictly to 1.0 so exact Bayes' theorem holds cleanly for both
 * full and partial evidence queries.
 */
export const SYNTHETIC_BAYESIAN_SPEC: BayesianNetworkSpec = {
  id: 'SYNTH-BN-OPS03',
  targetEventId: 'OPS-03',
  targetEventLabel: 'Elevated Train Operations Vulnerability (T)',
  description:
    'Illustrative synthetic conditional probability model estimating posterior probability P(T | e) given observed states on Backup Power, Radio/Comms Link, and Interlocking. All priors and likelihoods are declared synthetic assumptions.',
  priorT: 0.14,
  evidenceNodes: [
    {
      nodeId: 'PWR-03',
      label: 'Backup Power / UPS Unit',
      subsystemLabel: 'Power Supply',
      likelihoodGivenT: {
        normal: 0.18,
        degraded: 0.44,
        failed: 0.38,
      },
      likelihoodGivenNotT: {
        normal: 0.78,
        degraded: 0.18,
        failed: 0.04,
      },
    },
    {
      nodeId: 'COM-02',
      label: 'Radio / Comms Link Beta',
      subsystemLabel: 'Communications',
      likelihoodGivenT: {
        normal: 0.16,
        degraded: 0.48,
        failed: 0.36,
      },
      likelihoodGivenNotT: {
        normal: 0.76,
        degraded: 0.20,
        failed: 0.04,
      },
    },
    {
      nodeId: 'SIG-01',
      label: 'Trackside Interlocking Unit',
      subsystemLabel: 'Signalling',
      likelihoodGivenT: {
        normal: 0.12,
        degraded: 0.42,
        failed: 0.46,
      },
      likelihoodGivenNotT: {
        normal: 0.84,
        degraded: 0.14,
        failed: 0.02,
      },
    },
  ],
}
