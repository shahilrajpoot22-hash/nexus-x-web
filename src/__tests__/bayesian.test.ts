import { describe, expect, it } from 'vitest'
import { SYNTHETIC_BAYESIAN_SPEC } from '../data/bayesianCpts'
import {
  computeBayesianPosterior,
  computeBayesianPriorSensitivity,
  validateBayesianSpec,
} from '../lib/math/bayesian'

describe('Bayesian Probability Reasoning (PDF §3.D)', () => {
  it('validates that all synthetic CPT distributions satisfy probability axioms', () => {
    const check = validateBayesianSpec(SYNTHETIC_BAYESIAN_SPEC)
    expect(check.isValid).toBe(true)
    expect(check.errors).toEqual([])
  })

  it('returns the prior unchanged when no evidence is observed', () => {
    const res = computeBayesianPosterior(SYNTHETIC_BAYESIAN_SPEC, {})
    expect(res.posteriorT).toBeCloseTo(SYNTHETIC_BAYESIAN_SPEC.priorT, 10)
    expect(res.evidenceProbability).toBeCloseTo(1.0, 10)
  })

  it('matches hand-calculated Bayes theorem posterior for degraded PWR-03 + COM-02', () => {
    const res = computeBayesianPosterior(SYNTHETIC_BAYESIAN_SPEC, {
      'PWR-03': 'degraded',
      'COM-02': 'degraded',
    })

    // Hand calculation:
    // P(T) = 0.14, P(¬T) = 0.86
    // P(e | T) = 0.44 * 0.48 = 0.2112
    // P(e | ¬T) = 0.18 * 0.20 = 0.0360
    // P(e) = 0.2112 * 0.14 + 0.0360 * 0.86 = 0.029568 + 0.03096 = 0.060528
    // P(T | e) = 0.029568 / 0.060528 = 0.4885011895...
    expect(res.likelihoodGivenT).toBeCloseTo(0.2112, 10)
    expect(res.likelihoodGivenNotT).toBeCloseTo(0.0360, 10)
    expect(res.evidenceProbability).toBeCloseTo(0.060528, 10)
    expect(res.posteriorT).toBeCloseTo(0.029568 / 0.060528, 8)
    expect(res.posteriorT).toBeGreaterThan(res.priorT)
  })

  it('increases posterior monotonically as evidence moves from normal to degraded to failed', () => {
    const normal = computeBayesianPosterior(SYNTHETIC_BAYESIAN_SPEC, {
      'PWR-03': 'normal',
      'COM-02': 'normal',
      'SIG-01': 'normal',
    })
    const degraded = computeBayesianPosterior(SYNTHETIC_BAYESIAN_SPEC, {
      'PWR-03': 'degraded',
      'COM-02': 'degraded',
      'SIG-01': 'degraded',
    })
    const failed = computeBayesianPosterior(SYNTHETIC_BAYESIAN_SPEC, {
      'PWR-03': 'failed',
      'COM-02': 'failed',
      'SIG-01': 'failed',
    })

    expect(normal.posteriorT).toBeLessThan(SYNTHETIC_BAYESIAN_SPEC.priorT)
    expect(degraded.posteriorT).toBeGreaterThan(normal.posteriorT)
    expect(failed.posteriorT).toBeGreaterThan(degraded.posteriorT)
    expect(failed.posteriorT).toBeLessThanOrEqual(1)
  })

  it('produces monotonic prior sensitivity sweep and catches malformed CPTs', () => {
    const sweep = computeBayesianPriorSensitivity(SYNTHETIC_BAYESIAN_SPEC, { 'PWR-03': 'degraded' }, 10)
    expect(sweep).toHaveLength(10)
    for (let i = 1; i < sweep.length; i++) {
      expect(sweep[i].posteriorT).toBeGreaterThan(sweep[i - 1].posteriorT)
    }

    const brokenSpec = {
      ...SYNTHETIC_BAYESIAN_SPEC,
      priorT: 1.4,
      evidenceNodes: [
        {
          ...SYNTHETIC_BAYESIAN_SPEC.evidenceNodes[0],
          likelihoodGivenT: { normal: 0.5, degraded: 0.5, failed: 0.5 },
        },
      ],
    }
    const validation = validateBayesianSpec(brokenSpec)
    expect(validation.isValid).toBe(false)
    expect(validation.errors.length).toBeGreaterThanOrEqual(2)
  })

  it('guards cleanly against degenerate zero-evidence probability (0/0)', () => {
    const zeroSpec = {
      ...SYNTHETIC_BAYESIAN_SPEC,
      evidenceNodes: [
        {
          ...SYNTHETIC_BAYESIAN_SPEC.evidenceNodes[0],
          likelihoodGivenT: { normal: 1, degraded: 0, failed: 0 },
          likelihoodGivenNotT: { normal: 1, degraded: 0, failed: 0 },
        },
      ],
    }
    const res = computeBayesianPosterior(zeroSpec, { 'PWR-03': 'failed' })
    expect(res.evidenceProbability).toBe(0)
    expect(Number.isFinite(res.posteriorT)).toBe(true)
    expect(res.posteriorT).toBe(zeroSpec.priorT)
  })
})
