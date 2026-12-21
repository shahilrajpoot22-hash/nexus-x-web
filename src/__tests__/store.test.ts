import { beforeEach, describe, expect, it } from 'vitest'
import { useNexusStore } from '../store/useNexusStore'

describe('useNexusStore interactive state wiring', () => {
  beforeEach(() => {
    useNexusStore.getState().resetToDefaults()
  })

  it('starts in Exact PDF Single-Hop mode with Hidden Interaction preset and OPS-01 selected', () => {
    const s = useNexusStore.getState()
    expect(s.exposureMode).toBe('pdf_single_hop')
    expect(s.aggregatorMode).toBe('weighted_mean')
    expect(s.presetId).toBe('hidden_interaction_pdf')
    expect(s.selectedNodeId).toBe('OPS-01')
    expect(s.activeConeNodeIds.has('PWR-03')).toBe(true)
    expect(s.activeConeNodeIds.has('COM-02')).toBe(true)
  })

  it('recomputes exposure cleanly on mode toggle and preset switching', () => {
    const store = useNexusStore.getState()
    const singleSys = store.exposureSummary.systemExposure

    store.setExposureMode('cascade_extension')
    const cascadeSys = useNexusStore.getState().exposureSummary.systemExposure
    expect(cascadeSys).toBeGreaterThan(singleSys)

    store.selectPreset('baseline_nominal')
    const nominalSys = useNexusStore.getState().exposureSummary.systemExposure
    expect(nominalSys).toBeLessThan(cascadeSys)
  })

  it('updates node condition, edge weight, provenance tag, and resets cleanly', () => {
    const store = useNexusStore.getState()
    store.setNodeConditionScore('PWR-01', 0.85)
    expect(useNexusStore.getState().conditions['PWR-01'].provenance).toBe('user_assumption')
    expect(useNexusStore.getState().conditions['PWR-01'].score).toBeCloseTo(0.85, 8)

    store.selectEdge('E-COM02-OPS01')
    expect(useNexusStore.getState().selectedNodeId).toBeNull()
    expect(useNexusStore.getState().selectedEdgeId).toBe('E-COM02-OPS01')

    store.setEdgeWeight('E-COM02-OPS01', 0.25)
    const edited = useNexusStore.getState().graph.edges.find((e) => e.id === 'E-COM02-OPS01')!
    expect(edited.weight).toBeCloseTo(0.25, 8)
    expect(edited.provenance).toBe('user_assumption')

    store.resetToDefaults()
    const reset = useNexusStore.getState()
    expect(reset.conditions['PWR-01'].provenance).toBe('synthetic_default')
    expect(reset.graph.edges.find((e) => e.id === 'E-COM02-OPS01')!.weight).toBeCloseTo(0.78, 8)
  })

  it('toggles 2D SVG mode and steps propagation wave layers deterministically', () => {
    const store = useNexusStore.getState()
    store.setViewportMode('2d')
    expect(useNexusStore.getState().viewportMode).toBe('2d')

    store.setPropagationLayer(2)
    store.advancePropagationLayer()
    expect(useNexusStore.getState().propagationLayer).toBe(3)

    store.setPropagationLayer(5)
    store.advancePropagationLayer()
    expect(useNexusStore.getState().propagationLayer).toBe(1)
  })
})
