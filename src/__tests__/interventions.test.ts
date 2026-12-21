import { describe, expect, it } from 'vitest'
import { SYNTH_METRO_16 } from '../data/synthMetro16'
import { getPresetById } from '../data/presets'
import { INTERVENTION_ACTIONS } from '../data/interventions'
import { applyInterventionAction, rankInterventions } from '../lib/math/interventions'

describe('Intervention Prioritisation Calculator (PDF §3.F)', () => {
  it('computes Priority(a) = [E(S before) - E(S after)] / Effort(a) exactly and deterministically', () => {
    const preset = getPresetById('hidden_interaction_pdf')
    const results = rankInterventions(SYNTH_METRO_16, preset.conditions, INTERVENTION_ACTIONS, {
      exposureMode: 'pdf_single_hop',
      aggregatorMode: 'weighted_mean',
      method: 'deterministic',
    })

    expect(results).toHaveLength(INTERVENTION_ACTIONS.length)

    // Sorted descending by priorityScore
    for (let i = 1; i < results.length; i++) {
      expect(results[i - 1].priorityScore).toBeGreaterThanOrEqual(results[i].priorityScore)
    }

    // Exact formula verification for every action
    for (const r of results) {
      expect(r.exposureReduction).toBeCloseTo(r.exposureBefore - r.exposureAfter, 10)
      expect(r.priorityScore).toBeCloseTo(r.exposureReduction / r.effort, 10)
      expect(r.exposureReduction).toBeGreaterThanOrEqual(0)
    }
  })

  it('does not mutate source graph or condition objects when applying actions', () => {
    const preset = getPresetById('hidden_interaction_pdf')
    const originalScore = preset.conditions['PWR-03'].score
    const originalWeight = SYNTH_METRO_16.edges.find((e) => e.id === 'E-COM02-OPS01')!.weight

    const applied = applyInterventionAction(
      SYNTH_METRO_16,
      preset.conditions,
      INTERVENTION_ACTIONS.find((a) => a.id === 'ACT-EDGE-COM02-OPS01')!,
    )

    expect(SYNTH_METRO_16.edges.find((e) => e.id === 'E-COM02-OPS01')!.weight).toBe(originalWeight)
    expect(preset.conditions['PWR-03'].score).toBe(originalScore)
    expect(applied.graph.edges.find((e) => e.id === 'E-COM02-OPS01')!.weight).toBeLessThan(
      originalWeight,
    )
    expect(applied.graph.edges.find((e) => e.id === 'E-COM02-OPS01')!.provenance).toBe(
      'user_assumption',
    )
  })

  it('supports paired-seed Monte Carlo intervention comparison reproducibly', () => {
    const preset = getPresetById('hidden_interaction_pdf')
    const sampleActions = INTERVENTION_ACTIONS.slice(0, 3)

    const a = rankInterventions(SYNTH_METRO_16, preset.conditions, sampleActions, {
      exposureMode: 'pdf_single_hop',
      aggregatorMode: 'weighted_mean',
      method: 'monte_carlo_paired',
      trials: 300,
      seed: 777,
    })
    const b = rankInterventions(SYNTH_METRO_16, preset.conditions, sampleActions, {
      exposureMode: 'pdf_single_hop',
      aggregatorMode: 'weighted_mean',
      method: 'monte_carlo_paired',
      trials: 300,
      seed: 777,
    })

    expect(a).toEqual(b)
    expect(a[0].method).toBe('monte_carlo_paired')
  })

  it('guards cleanly against zero or invalid effort override', () => {
    const preset = getPresetById('hidden_interaction_pdf')
    const [first] = rankInterventions(
      SYNTH_METRO_16,
      preset.conditions,
      [INTERVENTION_ACTIONS[0]],
      {
        exposureMode: 'pdf_single_hop',
        aggregatorMode: 'weighted_mean',
        effortOverrides: { [INTERVENTION_ACTIONS[0].id]: 0 },
      },
    )
    expect(Number.isFinite(first.priorityScore)).toBe(true)
    expect(first.effort).toBe(1.0)
  })
})
