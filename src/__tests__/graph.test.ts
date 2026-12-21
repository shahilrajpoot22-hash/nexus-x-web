import { describe, expect, it } from 'vitest'
import { SYNTH_METRO_16 } from '../data/synthMetro16'
import {
  getDownstreamCone,
  getUpstreamCone,
  validateDag,
  wouldCreateCycle,
} from '../lib/math/graph'
import type { MetroGraph } from '../types/graph'

describe('Graph & DAG utilities (PDF §3.A)', () => {
  it('validates SYNTH-METRO-16 as a clean 16-node, 5-layer DAG', () => {
    expect(SYNTH_METRO_16.nodes).toHaveLength(16)
    expect(SYNTH_METRO_16.edges.length).toBeGreaterThanOrEqual(20)

    const layers = new Set(SYNTH_METRO_16.nodes.map((n) => n.layer))
    expect(Array.from(layers).sort()).toEqual([1, 2, 3, 4, 5])

    const check = validateDag(SYNTH_METRO_16)
    expect(check.isValidDag).toBe(true)
    expect(check.topologicalOrder).toHaveLength(16)
    expect(check.cycleNodeIds).toEqual([])
    expect(check.danglingEdges).toEqual([])
    expect(check.duplicateEdgeIds).toEqual([])

    // Verify all edge weights are valid scenario parameters in [0, 1]
    for (const edge of SYNTH_METRO_16.edges) {
      expect(edge.weight).toBeGreaterThanOrEqual(0)
      expect(edge.weight).toBeLessThanOrEqual(1)
      expect(edge.provenance).toBe('synthetic_default')
    }
  })

  it('maintains valid topological ordering where every source precedes target', () => {
    const check = validateDag(SYNTH_METRO_16)
    const indexById = new Map(check.topologicalOrder.map((id, idx) => [id, idx]))

    for (const edge of SYNTH_METRO_16.edges) {
      expect(indexById.get(edge.source)!).toBeLessThan(indexById.get(edge.target)!)
    }
  })

  it('detects self-loops and multi-hop cycles accurately', () => {
    expect(wouldCreateCycle(SYNTH_METRO_16, 'OPS-01', 'OPS-01')).toBe(true)
    expect(wouldCreateCycle(SYNTH_METRO_16, 'OPS-03', 'PWR-03')).toBe(true)
    expect(wouldCreateCycle(SYNTH_METRO_16, 'PWR-01', 'OPS-03')).toBe(false)

    const cyclicGraph: MetroGraph = {
      ...SYNTH_METRO_16,
      edges: [
        ...SYNTH_METRO_16.edges,
        {
          id: 'E-CYCLE-TEST',
          source: 'OPS-03',
          target: 'PWR-03',
          weight: 0.5,
          rationale: 'Intentional cycle for validation test.',
          provenance: 'user_assumption',
        },
      ],
    }

    const res = validateDag(cyclicGraph)
    expect(res.isValidDag).toBe(false)
    expect(res.cycleNodeIds.length).toBeGreaterThan(0)
  })

  it('detects dangling edges and duplicate edge IDs', () => {
    const badGraph: MetroGraph = {
      ...SYNTH_METRO_16,
      edges: [
        ...SYNTH_METRO_16.edges,
        { ...SYNTH_METRO_16.edges[0] },
        {
          id: 'E-DANGLING',
          source: 'GHOST-01',
          target: 'OPS-03',
          weight: 0.4,
          rationale: 'Dangling test edge.',
          provenance: 'user_assumption',
        },
      ],
    }

    const res = validateDag(badGraph)
    expect(res.isValidDag).toBe(false)
    expect(res.duplicateEdgeIds).toContain(SYNTH_METRO_16.edges[0].id)
    expect(res.danglingEdges).toHaveLength(1)
  })

  it('computes accurate upstream and downstream cones for PDF hypothetical nodes', () => {
    const upstreamOps01 = getUpstreamCone(SYNTH_METRO_16, 'OPS-01')
    expect(upstreamOps01.nodeIds.has('PWR-03')).toBe(true)
    expect(upstreamOps01.nodeIds.has('COM-02')).toBe(true)
    expect(upstreamOps01.nodeIds.has('OPS-01')).toBe(true)
    expect(upstreamOps01.nodeIds.has('OPS-03')).toBe(false)

    const downstreamPwr03 = getDownstreamCone(SYNTH_METRO_16, 'PWR-03')
    expect(downstreamPwr03.nodeIds.has('COM-02')).toBe(true)
    expect(downstreamPwr03.nodeIds.has('SIG-01')).toBe(true)
    expect(downstreamPwr03.nodeIds.has('OPS-01')).toBe(true)
    expect(downstreamPwr03.nodeIds.has('OPS-03')).toBe(true)
  })
})
