import type { ComponentState } from '../../types/graph'
import type { BayesianResult } from '../../types/simulation'
import type { BayesianNetworkSpec } from '../../data/bayesianCpts'
import { clampUnit } from './prng'

export interface CptValidationResult {
  isValid: boolean
  errors: string[]
}

const PROB_SUM_TOLERANCE = 1e-6

function normalizeTriple(t: Record<ComponentState, number>): Record<ComponentState, number> {
  const n = Math.max(0, Number.isFinite(t.normal) ? t.normal : 0)
  const d = Math.max(0, Number.isFinite(t.degraded) ? t.degraded : 0)
  const f = Math.max(0, Number.isFinite(t.failed) ? t.failed : 0)
  const sum = n + d + f
  if (sum <= 0) return { normal: 1, degraded: 0, failed: 0 }
  return { normal: n / sum, degraded: d / sum, failed: f / sum }
}

/**
 * Validate that the declared synthetic Bayesian network prior and CPT rows satisfy
 * basic probability axioms (entries in [0, 1], conditional distributions sum to 1).
 */
export function validateBayesianSpec(spec: BayesianNetworkSpec): CptValidationResult {
  const errors: string[] = []

  if (!Number.isFinite(spec.priorT) || spec.priorT < 0 || spec.priorT > 1) {
    errors.push(`Prior P(T) must be in [0, 1], received ${spec.priorT}.`)
  }

  for (const node of spec.evidenceNodes) {
    const states: ComponentState[] = ['normal', 'degraded', 'failed']
    let sumT = 0
    let sumNotT = 0

    for (const s of states) {
      const pT = node.likelihoodGivenT[s]
      const pNT = node.likelihoodGivenNotT[s]
      if (!Number.isFinite(pT) || pT < 0 || pT > 1) {
        errors.push(`${node.nodeId} P(${s} | T) out of [0, 1]: ${pT}.`)
      }
      if (!Number.isFinite(pNT) || pNT < 0 || pNT > 1) {
        errors.push(`${node.nodeId} P(${s} | ¬T) out of [0, 1]: ${pNT}.`)
      }
      sumT += pT
      sumNotT += pNT
    }

    if (Math.abs(sumT - 1) > PROB_SUM_TOLERANCE) {
      errors.push(`${node.nodeId} P(state | T) sums to ${sumT.toFixed(6)}, expected 1.0.`)
    }
    if (Math.abs(sumNotT - 1) > PROB_SUM_TOLERANCE) {
      errors.push(`${node.nodeId} P(state | ¬T) sums to ${sumNotT.toFixed(6)}, expected 1.0.`)
    }
  }

  return { isValid: errors.length === 0, errors }
}

/**
 * Exact Bayes' Theorem update (PDF Section 3.D):
 *   P(T | e) = [P(e | T) * P(T)] / P(e)
 *   where P(e) = P(e | T) * P(T) + P(e | ¬T) * P(¬T)
 *
 * Supports empty, partial, or complete evidence assignments across the synthetic subnet.
 * Uses normalized conditional tables to guard against user-edited unnormalized inputs.
 */
export function computeBayesianPosterior(
  spec: BayesianNetworkSpec,
  evidence: Partial<Record<string, ComponentState>>,
  overridePriorT?: number,
): BayesianResult {
  const priorT = clampUnit(overridePriorT ?? spec.priorT)
  const priorNotT = 1 - priorT

  let likelihoodGivenT = 1
  let likelihoodGivenNotT = 1
  const cleanEvidence: Record<string, ComponentState> = {}

  for (const node of spec.evidenceNodes) {
    const observed = evidence[node.nodeId]
    if (!observed) continue
    cleanEvidence[node.nodeId] = observed

    const normT = normalizeTriple(node.likelihoodGivenT)
    const normNotT = normalizeTriple(node.likelihoodGivenNotT)

    likelihoodGivenT *= normT[observed]
    likelihoodGivenNotT *= normNotT[observed]
  }

  const numerator = likelihoodGivenT * priorT
  const evidenceProbability = numerator + likelihoodGivenNotT * priorNotT

  // Guard 0/0 degenerate case (e.g., impossible evidence assigned 0 likelihood under both T and ¬T)
  const posteriorT =
    evidenceProbability > 0 ? clampUnit(numerator / evidenceProbability) : priorT

  return {
    targetEventLabel: spec.targetEventLabel,
    priorT,
    likelihoodGivenT,
    likelihoodGivenNotT,
    evidenceProbability,
    posteriorT,
    evidence: cleanEvidence,
  }
}

export interface BayesianSensitivityPoint {
  priorT: number
  posteriorT: number
}

/**
 * Sweep prior P(T) across [0.02, 0.90] to visualize how posterior P(T | e) depends
 * on declared synthetic prior assumptions.
 */
export function computeBayesianPriorSensitivity(
  spec: BayesianNetworkSpec,
  evidence: Partial<Record<string, ComponentState>>,
  steps = 19,
): BayesianSensitivityPoint[] {
  const count = Math.max(2, Math.floor(steps))
  const points: BayesianSensitivityPoint[] = []
  const minPrior = 0.02
  const maxPrior = 0.90

  for (let i = 0; i < count; i++) {
    const p = minPrior + ((maxPrior - minPrior) * i) / (count - 1)
    const result = computeBayesianPosterior(spec, evidence, p)
    points.push({
      priorT: Number(p.toFixed(4)),
      posteriorT: result.posteriorT,
    })
  }

  return points
}
