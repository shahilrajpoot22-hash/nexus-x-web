import { describe, expect, it } from 'vitest'
import { SYNTH_METRO_16 } from '../data/synthMetro16'
import { getPresetById } from '../data/presets'
import { computeGraphExposure } from '../lib/math/exposure'
import { classifyConnectionTier, computePropagationSchedule } from '../lib/math/propagation'

describe('Topological Propagation Schedule (Math-Driven Animation Timing)', () => {
  it('assigns strict causal edge windows obeying DAG dependency order', () => {
    const preset = getPresetById('hidden_interaction_pdf')
    const summary = computeGraphExposure(SYNTH_METRO_16, preset.conditions, 'pdf_single_hop')
    const schedule = computePropagationSchedule(SYNTH_METRO_16, summary, 'pdf_single_hop')

    for (const edge of SYNTH_METRO_16.edges) {
      const win = schedule.edgeWindow[edge.id]
      expect(win.start).toBeGreaterThanOrEqual(schedule.nodeArrival[edge.source])
      expect(win.end).toBeGreaterThan(win.start)
      expect(schedule.nodeDepth[edge.target]).toBeGreaterThan(schedule.nodeDepth[edge.source])
    }
  })

  it('classifies PDF hypothetical COM-02 -> OPS-01 and PWR-03 -> OPS-01 as propagated risk paths', () => {
    const preset = getPresetById('hidden_interaction_pdf')
    const summary = computeGraphExposure(SYNTH_METRO_16, preset.conditions, 'pdf_single_hop')
    const schedule = computePropagationSchedule(SYNTH_METRO_16, summary, 'pdf_single_hop')

    expect(schedule.edgeTier['E-COM02-OPS01']).toBe('propagated')
    expect(schedule.edgeTier['E-PWR03-OPS01']).toBe('propagated')
    expect(schedule.edgeTier['E-PWR03-SIG01']).toBe('propagated')
    expect(schedule.edgeTier['E-COM02-SIG01']).toBe('propagated')
    expect(schedule.seedNodeIds).toContain('PWR-03')
    expect(schedule.seedNodeIds).toContain('COM-02')
  })

  it('classifies baseline nominal edges as normal connections', () => {
    const nominal = getPresetById('baseline_nominal')
    const summary = computeGraphExposure(SYNTH_METRO_16, nominal.conditions, 'pdf_single_hop')
    const schedule = computePropagationSchedule(SYNTH_METRO_16, summary, 'pdf_single_hop')

    const propagatedCount = Object.values(schedule.edgeTier).filter((t) => t === 'propagated').length
    expect(propagatedCount).toBe(0)
    expect(classifyConnectionTier(0.03)).toBe('normal')
    expect(classifyConnectionTier(0.14)).toBe('affected')
    expect(classifyConnectionTier(0.25)).toBe('propagated')
  })
})
