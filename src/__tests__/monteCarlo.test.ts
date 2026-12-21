import { describe, expect, it } from 'vitest'
import { SYNTH_METRO_16 } from '../data/synthMetro16'
import { getPresetById } from '../data/presets'
import { computePercentile, runMonteCarloSimulation } from '../lib/math/monteCarlo'
import { createSeededRng, normalizeDistribution } from '../lib/math/prng'

describe('Seeded Monte Carlo Simulation (PDF §3.E)', () => {
  it('produces bit-identical results when given the same PRNG seed', () => {
    const preset = getPresetById('hidden_interaction_pdf')
    const opts = {
      trials: 400,
      seed: 20261222,
      thresholdTau: 0.45,
      exposureMode: 'pdf_single_hop' as const,
      aggregatorMode: 'weighted_mean' as const,
    }

    const runA = runMonteCarloSimulation(SYNTH_METRO_16, preset.conditions, opts)
    const runB = runMonteCarloSimulation(SYNTH_METRO_16, preset.conditions, opts)

    expect(runA.meanExposure).toBe(runB.meanExposure)
    expect(runA.exceedanceCount).toBe(runB.exceedanceCount)
    expect(runA.exceedanceProbability).toBe(runB.exceedanceProbability)
    expect(runA.percentiles).toEqual(runB.percentiles)
    expect(runA.samples).toEqual(runB.samples)
    expect(runA.runtimeMs).toBeGreaterThanOrEqual(0)
  })

  it('satisfies exact histogram count, exceedance fraction, and percentile ordering', () => {
    const preset = getPresetById('triple_moderate_storm')
    const res = runMonteCarloSimulation(SYNTH_METRO_16, preset.conditions, {
      trials: 600,
      seed: 42,
      thresholdTau: 0.5,
      exposureMode: 'cascade_extension',
      aggregatorMode: 'weighted_mean',
      histogramBins: 20,
    })

    const totalHist = res.histogram.reduce((acc, bin) => acc + bin.count, 0)
    expect(totalHist).toBe(600)
    expect(res.exceedanceProbability).toBeCloseTo(res.exceedanceCount / res.trials, 12)
    expect(res.percentiles.p5).toBeLessThanOrEqual(res.percentiles.p50)
    expect(res.percentiles.p50).toBeLessThanOrEqual(res.percentiles.p90)
    expect(res.percentiles.p90).toBeLessThanOrEqual(res.percentiles.p95)
    expect(res.convergence[res.convergence.length - 1].runningMean).toBeCloseTo(
      res.meanExposure,
      10,
    )
  })

  it('produces strictly higher mean exposure for disturbed scenarios than Baseline Nominal', () => {
    const nominal = getPresetById('baseline_nominal')
    const storm = getPresetById('triple_moderate_storm')

    const mcNominal = runMonteCarloSimulation(SYNTH_METRO_16, nominal.conditions, {
      trials: 500,
      seed: 1001,
      thresholdTau: 0.5,
      exposureMode: 'pdf_single_hop',
      aggregatorMode: 'weighted_mean',
    })
    const mcStorm = runMonteCarloSimulation(SYNTH_METRO_16, storm.conditions, {
      trials: 500,
      seed: 1001,
      thresholdTau: 0.5,
      exposureMode: 'pdf_single_hop',
      aggregatorMode: 'weighted_mean',
    })

    expect(mcStorm.meanExposure).toBeGreaterThan(mcNominal.meanExposure)
    expect(mcStorm.exceedanceProbability).toBeGreaterThanOrEqual(mcNominal.exceedanceProbability)
  })

  it('handles PRNG boundaries, degenerate distributions, and percentile interpolation', () => {
    const rng = createSeededRng(123)
    for (let i = 0; i < 100; i++) {
      const val = rng()
      expect(val).toBeGreaterThanOrEqual(0)
      expect(val).toBeLessThan(1)
    }

    expect(normalizeDistribution({ normal: 0, degraded: 0, failed: 0 })).toEqual({
      normal: 1,
      degraded: 0,
      failed: 0,
    })
    expect(computePercentile([], 0.5)).toBe(0)
    expect(computePercentile([10, 20, 30], 0.5)).toBeCloseTo(20, 10)
    expect(computePercentile([10, 20], 0.25)).toBeCloseTo(12.5, 10)
  })
})
