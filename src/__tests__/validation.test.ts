import { describe, expect, it } from 'vitest'
import { SYNTH_METRO_16 } from '../data/synthMetro16'
import { SCENARIO_PRESETS } from '../data/presets'
import { runValidationSuite } from '../lib/math/validation'

describe('PDF Page 5 Validation Suite', () => {
  it('evaluates planted scenarios and demonstrates higher top-k capture than baseline', () => {
    const report = runValidationSuite(SYNTH_METRO_16, SCENARIO_PRESETS, 'pdf_single_hop', 'weighted_mean')

    expect(report.scenarios.length).toBeGreaterThanOrEqual(3)
    expect(report.sensitivitySweep).toHaveLength(5)
    expect(report.totalRuntimeMs).toBeGreaterThanOrEqual(0)

    const pdfHidden = report.scenarios.find((s) => s.presetId === 'hidden_interaction_pdf')!
    expect(pdfHidden.baselineTop3Hits).toBe(0)
    expect(pdfHidden.nexusTop3Hits).toBe(2)

    const totalBaselineTop3 = report.scenarios.reduce((acc, s) => acc + s.baselineTop3Hits, 0)
    const totalNexusTop3 = report.scenarios.reduce((acc, s) => acc + s.nexusTop3Hits, 0)
    expect(totalNexusTop3).toBeGreaterThan(totalBaselineTop3)

    // Edge weight sensitivity sweep must increase monotonically with perturbation factor
    for (let i = 1; i < report.sensitivitySweep.length; i++) {
      expect(report.sensitivitySweep[i].systemExposure).toBeGreaterThanOrEqual(
        report.sensitivitySweep[i - 1].systemExposure,
      )
    }

    // Nominal (0%) row must have delta 0
    const nominal = report.sensitivitySweep.find((r) => r.perturbationFactor === 1.0)!
    expect(nominal.deltaFromNominal).toBeCloseTo(0, 10)
  })
})
