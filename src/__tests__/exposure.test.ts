import { describe, expect, it } from 'vitest'
import { SYNTH_METRO_16 } from '../data/synthMetro16'
import { getPresetById } from '../data/presets'
import {
  aggregateSystemExposure,
  computeGraphExposure,
  computeGraphExposureFromScores,
  computeNoisyOr,
} from '../lib/math/exposure'
import { explainNodeExposure } from '../lib/math/explain'
import type { MetroGraph } from '../types/graph'

describe('Noisy-OR Exposure Engine & Explainability (PDF §3.B–C)', () => {
  it('matches hand-calculated Noisy-OR formulas on a minimal 3-node graph', () => {
    const mini: MetroGraph = {
      id: 'MINI-3',
      name: 'Minimal Test DAG',
      description: 'Hand-verified fixture',
      nodes: [
        { id: 'A', label: 'A', shortLabel: 'A', subsystem: 'power', layer: 1, position: { x: 0, y: 0, z: 0 }, criticalityWeight: 1, description: '', provenance: 'synthetic_default' },
        { id: 'B', label: 'B', shortLabel: 'B', subsystem: 'communications', layer: 2, position: { x: 0, y: 1, z: 0 }, criticalityWeight: 1, description: '', provenance: 'synthetic_default' },
        { id: 'C', label: 'C', shortLabel: 'C', subsystem: 'operations', layer: 5, position: { x: 0, y: 2, z: 0 }, criticalityWeight: 2, description: '', provenance: 'synthetic_default' },
      ],
      edges: [
        { id: 'E-AC', source: 'A', target: 'C', weight: 0.7, rationale: '', provenance: 'synthetic_default' },
        { id: 'E-BC', source: 'B', target: 'C', weight: 0.8, rationale: '', provenance: 'synthetic_default' },
      ],
    }

    const summary = computeGraphExposureFromScores(mini, { A: 0.4, B: 0.5, C: 0.1 }, 'pdf_single_hop', 'weighted_mean')

    // Hand calculation:
    // E_C = 1 - (1 - 0.7*0.4)*(1 - 0.8*0.5) = 1 - 0.72 * 0.60 = 1 - 0.432 = 0.568
    // R_C = 1 - (1 - 0.1)*(1 - 0.568) = 1 - 0.9 * 0.432 = 0.6112
    expect(summary.nodes.A.incomingExposure).toBeCloseTo(0, 10)
    expect(summary.nodes.A.combinedExposure).toBeCloseTo(0.4, 10)
    expect(summary.nodes.C.incomingExposure).toBeCloseTo(0.568, 10)
    expect(summary.nodes.C.combinedExposure).toBeCloseTo(0.6112, 10)

    // Leave-one-out contributions:
    // Without B: E_C = 0.28 -> marginal(B) = 0.568 - 0.28 = 0.288
    // Without A: E_C = 0.40 -> marginal(A) = 0.568 - 0.40 = 0.168
    const contribB = summary.nodes.C.contributions.find((c) => c.sourceId === 'B')!
    const contribA = summary.nodes.C.contributions.find((c) => c.sourceId === 'A')!
    expect(contribB.marginalContribution).toBeCloseTo(0.288, 10)
    expect(contribA.marginalContribution).toBeCloseTo(0.168, 10)

    // System weighted mean: (1*0.4 + 1*0.5 + 2*0.6112) / 4 = 2.1224 / 4 = 0.5306
    expect(summary.systemExposure).toBeCloseTo(0.5306, 10)
  })

  it('handles extreme probability boundaries and NaN/out-of-range inputs safely', () => {
    expect(computeNoisyOr([])).toBe(0)
    expect(computeNoisyOr([0, 0, 0])).toBe(0)
    expect(computeNoisyOr([1, 0.5])).toBe(1)
    expect(computeNoisyOr([NaN, -5, 2])).toBe(1)

    // Safe leave-one-out when one parent contributes exactly 1.0 (no division-by-zero NaN)
    const mini: MetroGraph = {
      id: 'EXTREME-3',
      name: 'Extreme Fixture',
      description: '',
      nodes: [
        { id: 'A', label: 'A', shortLabel: 'A', subsystem: 'power', layer: 1, position: { x: 0, y: 0, z: 0 }, criticalityWeight: 1, description: '', provenance: 'synthetic_default' },
        { id: 'B', label: 'B', shortLabel: 'B', subsystem: 'power', layer: 1, position: { x: 1, y: 0, z: 0 }, criticalityWeight: 1, description: '', provenance: 'synthetic_default' },
        { id: 'C', label: 'C', shortLabel: 'C', subsystem: 'operations', layer: 5, position: { x: 0, y: 2, z: 0 }, criticalityWeight: 1, description: '', provenance: 'synthetic_default' },
      ],
      edges: [
        { id: 'E1', source: 'A', target: 'C', weight: 1.0, rationale: '', provenance: 'synthetic_default' },
        { id: 'E2', source: 'B', target: 'C', weight: 0.5, rationale: '', provenance: 'synthetic_default' },
      ],
    }

    const res = computeGraphExposureFromScores(mini, { A: 1.0, B: 0.4, C: 0.0 }, 'pdf_single_hop')
    expect(res.nodes.C.incomingExposure).toBe(1)
    expect(res.nodes.C.combinedExposure).toBe(1)
    expect(res.nodes.C.contributions.find((c) => c.sourceId === 'A')!.marginalContribution).toBeCloseTo(0.8, 10)
    expect(res.nodes.C.contributions.find((c) => c.sourceId === 'B')!.marginalContribution).toBe(0)
  })

  it('reveals hidden interacting nodes in the PDF hypothetical COM-02 + PWR-03 scenario', () => {
    const preset = getPresetById('hidden_interaction_pdf')
    const singleHop = computeGraphExposure(SYNTH_METRO_16, preset.conditions, 'pdf_single_hop', 'weighted_mean')

    const ops01 = singleHop.nodes['OPS-01']
    const sig01 = singleHop.nodes['SIG-01']

    // Both nodes look healthy alone (low local score, outside baseline top-5)
    expect(ops01.baselineRank).toBeGreaterThan(5)
    expect(sig01.baselineRank).toBeGreaterThan(5)

    // Under Exact PDF Single-Hop Noisy-OR, both jump into NEXUS-X top 2!
    expect(ops01.nexusRank).toBeLessThanOrEqual(2)
    expect(sig01.nexusRank).toBeLessThanOrEqual(2)
    expect(ops01.rankShift).toBeGreaterThan(5)
    expect(sig01.rankShift).toBeGreaterThan(5)

    const explanation = explainNodeExposure(SYNTH_METRO_16, ops01, 'pdf_single_hop')
    expect(explanation.headline).toContain('Hidden elevated exposure')
    expect(explanation.topDrivers.length).toBeGreaterThanOrEqual(2)
    expect(explanation.assumptionNote).toContain('synthetic')
  })

  it('propagates further downstream in Multi-Hop Cascade Extension than Exact PDF Single-Hop', () => {
    const preset = getPresetById('hidden_interaction_pdf')
    const singleHop = computeGraphExposure(SYNTH_METRO_16, preset.conditions, 'pdf_single_hop', 'top_level_ops')
    const cascade = computeGraphExposure(SYNTH_METRO_16, preset.conditions, 'cascade_extension', 'top_level_ops')

    // OPS-03 is downstream of OPS-01 and SIG-01, so cascade exposure >= single-hop
    expect(cascade.nodes['OPS-03'].combinedExposure).toBeGreaterThan(
      singleHop.nodes['OPS-03'].combinedExposure,
    )
    expect(cascade.systemExposure).toBeGreaterThan(singleHop.systemExposure)
  })

  it('supports all three documented S_k system exposure aggregators', () => {
    const scores: Record<string, number> = {}
    for (const n of SYNTH_METRO_16.nodes) scores[n.id] = 0.2
    scores['STN-03'] = 0.9
    scores['OPS-03'] = 0.45

    expect(aggregateSystemExposure(SYNTH_METRO_16, scores, 'peak_node')).toBeCloseTo(0.9, 10)
    expect(aggregateSystemExposure(SYNTH_METRO_16, scores, 'top_level_ops')).toBeCloseTo(0.45, 10)
    const mean = aggregateSystemExposure(SYNTH_METRO_16, scores, 'weighted_mean')
    expect(mean).toBeGreaterThan(0.2)
    expect(mean).toBeLessThan(0.9)
  })

  it('throws clearly when Multi-Hop Cascade Extension is run on a cyclic graph', () => {
    const cyclic: MetroGraph = {
      ...SYNTH_METRO_16,
      edges: [
        ...SYNTH_METRO_16.edges,
        { id: 'E-BAD-CYCLE', source: 'OPS-03', target: 'PWR-01', weight: 0.5, rationale: '', provenance: 'user_assumption' },
      ],
    }

    expect(() =>
      computeGraphExposureFromScores(cyclic, { 'PWR-01': 0.5 }, 'cascade_extension'),
    ).toThrow(/valid DAG/)
  })
})
