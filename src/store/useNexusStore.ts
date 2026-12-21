import { create } from 'zustand'
import { DEFAULT_MODEL_CONFIG } from '../data/defaults'
import { DEFAULT_PRESET_ID, getPresetById } from '../data/presets'
import { SYNTH_METRO_16 } from '../data/synthMetro16'
import {
  clampUnit,
  computeGraphExposure,
  computePropagationSchedule,
  getUpstreamCone,
  normalizeDistribution,
} from '../lib/math'
import type {
  AggregatorMode,
  ExposureMode,
  MetroGraph,
  NodeCondition,
} from '../types/graph'
import type { GraphExposureSummary } from '../types/simulation'
import type { PropagationSchedule } from '../lib/math/propagation'
import {
  computeExposureWithFallback,
  fetchGraphMetadata,
  validateGraphWithFallback,
} from '../lib/api/backendClient'

export type CameraPreset = 'isometric' | 'top' | 'side' | 'reset'
export type WorkflowStep = 1 | 2 | 3 | 4 | 5
export type ViewportMode = '3d' | '2d'
export type AnimationSpeed = 0.5 | 1 | 2

export interface CameraFocusRequest {
  kind: 'preset' | 'node' | 'layer'
  preset?: CameraPreset
  nodeId?: string
  layer?: number
  seq: number
}

function cloneGraph(graph: MetroGraph): MetroGraph {
  return {
    ...graph,
    nodes: graph.nodes.map((n) => ({ ...n, position: { ...n.position } })),
    edges: graph.edges.map((e) => ({ ...e })),
  }
}

function cloneConditions(conditions: Record<string, NodeCondition>): Record<string, NodeCondition> {
  const out: Record<string, NodeCondition> = {}
  for (const [id, c] of Object.entries(conditions)) {
    out[id] = {
      ...c,
      distribution: { ...c.distribution },
    }
  }
  return out
}

function deriveDistributionFromScore(score: number) {
  const s = clampUnit(score)
  if (s <= 0.1) return { normal: 0.9, degraded: 0.08, failed: 0.02 }
  if (s <= 0.25) {
    const degraded = 0.14 + s * 0.6
    const failed = 0.03 + s * 0.1
    return normalizeDistribution({ normal: 1 - degraded - failed, degraded, failed })
  }
  if (s <= 0.55) {
    const degraded = 0.42 + (s - 0.25) * 0.35
    const failed = 0.08 + (s - 0.25) * 0.45
    return normalizeDistribution({
      normal: Math.max(0.05, 1 - degraded - failed),
      degraded,
      failed,
    })
  }
  const failed = Math.min(0.82, 0.28 + (s - 0.55) * 1.1)
  const degraded = Math.min(0.45, 0.92 - failed)
  return normalizeDistribution({
    normal: Math.max(0.02, 1 - degraded - failed),
    degraded,
    failed,
  })
}

function recompute(
  graph: MetroGraph,
  conditions: Record<string, NodeCondition>,
  exposureMode: ExposureMode,
  aggregatorMode: AggregatorMode,
): { exposureSummary: GraphExposureSummary; propagationSchedule: PropagationSchedule } {
  const exposureSummary = computeGraphExposure(graph, conditions, exposureMode, aggregatorMode)
  const propagationSchedule = computePropagationSchedule(graph, exposureSummary, exposureMode)
  return { exposureSummary, propagationSchedule }
}

const initialGraph = cloneGraph(SYNTH_METRO_16)
const initialPreset = getPresetById(DEFAULT_PRESET_ID)
const initialConditions = cloneConditions(initialPreset.conditions)
const initialComputed = recompute(
  initialGraph,
  initialConditions,
  DEFAULT_MODEL_CONFIG.exposureMode,
  DEFAULT_MODEL_CONFIG.aggregatorMode,
)

let exposureSyncSeq = 0
let exposureSyncTimer: ReturnType<typeof setTimeout> | null = null
let exposureSyncController: AbortController | null = null

function scheduleBackendExposureSync(
  get: () => NexusStoreState,
  set: (partial: Partial<NexusStoreState>) => void,
  options: { debounceMs?: number; validateGraph?: boolean } = {},
) {
  // Keep Node/Vitest runs strictly synchronous without background handles
  if (typeof window === 'undefined') return

  if (exposureSyncTimer) {
    clearTimeout(exposureSyncTimer)
    exposureSyncTimer = null
  }
  const debounceMs = options.debounceMs ?? 0

  const run = async () => {
    const seq = ++exposureSyncSeq
    exposureSyncController?.abort()
    const controller = new AbortController()
    exposureSyncController = controller

    const { graph, conditions, exposureMode, aggregatorMode, presetId } = get()
    if (options.validateGraph) {
      await validateGraphWithFallback(graph, controller.signal)
    }
    const res = await computeExposureWithFallback(
      { graph, conditions, exposureMode, aggregatorMode, presetId },
      controller.signal,
    )
    if (controller.signal.aborted || seq !== exposureSyncSeq || res.source !== 'backend') {
      return
    }
    const propagationSchedule = computePropagationSchedule(graph, res.data, exposureMode)
    set({
      exposureSummary: res.data,
      propagationSchedule,
    })
  }

  if (debounceMs > 0) {
    exposureSyncTimer = setTimeout(() => {
      void run()
    }, debounceMs)
  } else {
    void run()
  }
}

export interface NexusStoreState {
  graph: MetroGraph
  presetId: string
  conditions: Record<string, NodeCondition>
  exposureMode: ExposureMode
  aggregatorMode: AggregatorMode
  exposureSummary: GraphExposureSummary
  propagationSchedule: PropagationSchedule

  // Interactive selection & hover
  selectedNodeId: string | null
  selectedEdgeId: string | null
  hoveredNodeId: string | null
  hoveredEdgeId: string | null
  activeConeNodeIds: Set<string>
  activeConeEdgeIds: Set<string>

  // View, animation & camera controls
  viewportMode: ViewportMode
  workflowStep: WorkflowStep
  propagationPlaying: boolean
  propagationLayer: number
  animationSpeed: AnimationSpeed
  replayCounter: number
  cameraPreset: CameraPreset
  cameraTrigger: number
  cameraFocus: CameraFocusRequest
  showLabels: boolean
  showParticles: boolean
  reduceMotionUser: boolean
  visibleLayers: Record<number, boolean>

  // Actions
  selectPreset: (presetId: string) => void
  setExposureMode: (mode: ExposureMode) => void
  setAggregatorMode: (mode: AggregatorMode) => void
  setNodeConditionScore: (nodeId: string, score: number) => void
  setEdgeWeight: (edgeId: string, weight: number) => void
  selectNode: (nodeId: string | null, focusCamera?: boolean) => void
  selectEdge: (edgeId: string | null) => void
  setHoveredNode: (nodeId: string | null) => void
  setHoveredEdge: (edgeId: string | null) => void
  setViewportMode: (mode: ViewportMode) => void
  setWorkflowStep: (step: WorkflowStep) => void
  setPropagationPlaying: (playing: boolean) => void
  setAnimationSpeed: (speed: AnimationSpeed) => void
  replayPropagation: () => void
  setPropagationLayer: (layer: number, focusCamera?: boolean) => void
  advancePropagationLayer: () => void
  requestCameraPreset: (preset: CameraPreset) => void
  focusLayerCamera: (layer: number) => void
  toggleLabels: () => void
  toggleParticles: () => void
  toggleReduceMotion: () => void
  toggleLayerVisibility: (layer: number) => void
  applyGraphSnapshot: (graph: MetroGraph, conditions: Record<string, NodeCondition>) => void
  hydrateFromBackend: () => void
  resetToDefaults: () => void
}

export const useNexusStore = create<NexusStoreState>((set, get) => ({
  graph: initialGraph,
  presetId: initialPreset.id,
  conditions: initialConditions,
  exposureMode: DEFAULT_MODEL_CONFIG.exposureMode,
  aggregatorMode: DEFAULT_MODEL_CONFIG.aggregatorMode,
  exposureSummary: initialComputed.exposureSummary,
  propagationSchedule: initialComputed.propagationSchedule,

  selectedNodeId: 'OPS-01',
  selectedEdgeId: null,
  hoveredNodeId: null,
  hoveredEdgeId: null,
  activeConeNodeIds: getUpstreamCone(initialGraph, 'OPS-01').nodeIds,
  activeConeEdgeIds: getUpstreamCone(initialGraph, 'OPS-01').edgeIds,

  viewportMode: '3d',
  workflowStep: 4,
  propagationPlaying: true,
  propagationLayer: 5,
  animationSpeed: 1,
  replayCounter: 1,
  cameraPreset: 'isometric',
  cameraTrigger: 0,
  cameraFocus: { kind: 'preset', preset: 'isometric', seq: 0 },
  showLabels: true,
  showParticles: true,
  reduceMotionUser: false,
  visibleLayers: { 1: true, 2: true, 3: true, 4: true, 5: true },

  selectPreset: (presetId) => {
    const preset = getPresetById(presetId)
    const nextConditions = cloneConditions(preset.conditions)
    const { graph, exposureMode, aggregatorMode, replayCounter, cameraFocus } = get()
    const computed = recompute(graph, nextConditions, exposureMode, aggregatorMode)

    const nextSelected =
      preset.plantedTargetNodeIds[0] ?? computed.exposureSummary.orderedByNexus[0]?.nodeId ?? null
    const cone = nextSelected
      ? getUpstreamCone(graph, nextSelected)
      : { nodeIds: new Set<string>(), edgeIds: new Set<string>() }

    set({
      presetId: preset.id,
      conditions: nextConditions,
      exposureSummary: computed.exposureSummary,
      propagationSchedule: computed.propagationSchedule,
      selectedNodeId: nextSelected,
      selectedEdgeId: null,
      activeConeNodeIds: cone.nodeIds,
      activeConeEdgeIds: cone.edgeIds,
      propagationPlaying: true,
      propagationLayer: 5,
      replayCounter: replayCounter + 1,
      cameraFocus: { kind: 'preset', preset: 'isometric', seq: cameraFocus.seq + 1 },
      workflowStep: 4,
    })
    scheduleBackendExposureSync(get, set)
  },

  setExposureMode: (exposureMode) => {
    const { graph, conditions, aggregatorMode, replayCounter } = get()
    const computed = recompute(graph, conditions, exposureMode, aggregatorMode)
    set({
      exposureMode,
      exposureSummary: computed.exposureSummary,
      propagationSchedule: computed.propagationSchedule,
      propagationPlaying: true,
      propagationLayer: 5,
      replayCounter: replayCounter + 1,
    })
    scheduleBackendExposureSync(get, set)
  },

  setAggregatorMode: (aggregatorMode) => {
    const { graph, conditions, exposureMode } = get()
    const computed = recompute(graph, conditions, exposureMode, aggregatorMode)
    set({
      aggregatorMode,
      exposureSummary: computed.exposureSummary,
      propagationSchedule: computed.propagationSchedule,
    })
    scheduleBackendExposureSync(get, set)
  },

  setNodeConditionScore: (nodeId, rawScore) => {
    const score = clampUnit(rawScore)
    const { graph, conditions, exposureMode, aggregatorMode } = get()
    const dist = deriveDistributionFromScore(score)
    const nextConditions: Record<string, NodeCondition> = {
      ...conditions,
      [nodeId]: {
        score,
        degradedProbability: clampUnit(dist.degraded + dist.failed),
        distribution: dist,
        provenance: 'user_assumption',
      },
    }
    const computed = recompute(graph, nextConditions, exposureMode, aggregatorMode)
    set({
      conditions: nextConditions,
      exposureSummary: computed.exposureSummary,
      propagationSchedule: computed.propagationSchedule,
      workflowStep: 3,
    })
    scheduleBackendExposureSync(get, set, { debounceMs: 120 })
  },

  setEdgeWeight: (edgeId, rawWeight) => {
    const weight = clampUnit(rawWeight)
    const { graph, conditions, exposureMode, aggregatorMode } = get()
    const nextGraph: MetroGraph = {
      ...graph,
      edges: graph.edges.map((e) =>
        e.id === edgeId ? { ...e, weight, provenance: 'user_assumption' } : e,
      ),
    }
    const computed = recompute(nextGraph, conditions, exposureMode, aggregatorMode)
    set({
      graph: nextGraph,
      exposureSummary: computed.exposureSummary,
      propagationSchedule: computed.propagationSchedule,
      workflowStep: 2,
    })
    scheduleBackendExposureSync(get, set, { debounceMs: 120, validateGraph: true })
  },

  selectNode: (nodeId, focusCamera = true) => {
    const { graph, cameraFocus } = get()
    if (!nodeId) {
      set({
        selectedNodeId: null,
        selectedEdgeId: null,
        activeConeNodeIds: new Set<string>(),
        activeConeEdgeIds: new Set<string>(),
      })
      return
    }
    const cone = getUpstreamCone(graph, nodeId)
    set({
      selectedNodeId: nodeId,
      selectedEdgeId: null,
      activeConeNodeIds: cone.nodeIds,
      activeConeEdgeIds: cone.edgeIds,
      workflowStep: 5,
      cameraFocus: focusCamera
        ? { kind: 'node', nodeId, seq: cameraFocus.seq + 1 }
        : cameraFocus,
    })
  },

  selectEdge: (edgeId) => {
    const { graph } = get()
    if (!edgeId) {
      set({ selectedEdgeId: null })
      return
    }
    const edge = graph.edges.find((e) => e.id === edgeId)
    set({
      selectedEdgeId: edgeId,
      selectedNodeId: null,
      activeConeNodeIds: edge ? new Set([edge.source, edge.target]) : new Set<string>(),
      activeConeEdgeIds: edge ? new Set([edge.id]) : new Set<string>(),
      workflowStep: 2,
    })
  },

  setHoveredNode: (hoveredNodeId) => set({ hoveredNodeId }),
  setHoveredEdge: (hoveredEdgeId) => set({ hoveredEdgeId }),
  setViewportMode: (viewportMode) => set({ viewportMode }),
  setWorkflowStep: (workflowStep) => {
    if (workflowStep === 1) {
      set({ workflowStep, propagationLayer: 5, selectedEdgeId: null })
    } else if (workflowStep === 2) {
      set({ workflowStep, propagationLayer: 5 })
    } else if (workflowStep === 4) {
      set((s) => ({
        workflowStep,
        propagationPlaying: true,
        propagationLayer: 5,
        replayCounter: s.replayCounter + 1,
      }))
    } else {
      set({ workflowStep })
    }
  },
  setPropagationPlaying: (propagationPlaying) => set({ propagationPlaying }),
  setAnimationSpeed: (animationSpeed) => set({ animationSpeed }),
  replayPropagation: () =>
    set((s) => ({
      propagationPlaying: true,
      propagationLayer: 5,
      replayCounter: s.replayCounter + 1,
      workflowStep: 4,
    })),
  setPropagationLayer: (layer, focusCamera = true) => {
    const clamped = Math.max(1, Math.min(5, Math.round(layer)))
    set((s) => ({
      propagationLayer: clamped,
      cameraFocus: focusCamera
        ? { kind: 'layer', layer: clamped, seq: s.cameraFocus.seq + 1 }
        : s.cameraFocus,
    }))
  },
  advancePropagationLayer: () => {
    const { propagationLayer, cameraFocus } = get()
    const next = propagationLayer >= 5 ? 1 : propagationLayer + 1
    set({
      propagationLayer: next,
      propagationPlaying: true,
      cameraFocus: { kind: 'layer', layer: next, seq: cameraFocus.seq + 1 },
    })
  },
  requestCameraPreset: (cameraPreset) =>
    set((s) => ({
      cameraPreset,
      cameraTrigger: s.cameraTrigger + 1,
      cameraFocus: { kind: 'preset', preset: cameraPreset, seq: s.cameraFocus.seq + 1 },
    })),
  focusLayerCamera: (layer) =>
    set((s) => ({
      cameraFocus: { kind: 'layer', layer, seq: s.cameraFocus.seq + 1 },
    })),
  toggleLabels: () => set((s) => ({ showLabels: !s.showLabels })),
  toggleParticles: () => set((s) => ({ showParticles: !s.showParticles })),
  toggleReduceMotion: () =>
    set((s) => ({
      reduceMotionUser: !s.reduceMotionUser,
      propagationPlaying: s.reduceMotionUser ? true : false,
    })),
  toggleLayerVisibility: (layer) =>
    set((s) => ({
      visibleLayers: { ...s.visibleLayers, [layer]: !s.visibleLayers[layer] },
    })),
  applyGraphSnapshot: (nextGraph, nextConditions) => {
    const { exposureMode, aggregatorMode, replayCounter } = get()
    const clonedGraph = cloneGraph(nextGraph)
    const clonedCond = cloneConditions(nextConditions)
    const computed = recompute(clonedGraph, clonedCond, exposureMode, aggregatorMode)
    const topId = computed.exposureSummary.orderedByNexus[0]?.nodeId ?? null
    const cone = topId
      ? getUpstreamCone(clonedGraph, topId)
      : { nodeIds: new Set<string>(), edgeIds: new Set<string>() }
    set({
      graph: clonedGraph,
      conditions: clonedCond,
      exposureSummary: computed.exposureSummary,
      propagationSchedule: computed.propagationSchedule,
      selectedNodeId: topId,
      selectedEdgeId: null,
      activeConeNodeIds: cone.nodeIds,
      activeConeEdgeIds: cone.edgeIds,
      propagationPlaying: true,
      propagationLayer: 5,
      replayCounter: replayCounter + 1,
    })
    scheduleBackendExposureSync(get, set, { validateGraph: true })
  },
  hydrateFromBackend: () => {
    if (typeof window === 'undefined') return
    void (async () => {
      const meta = await fetchGraphMetadata()
      if (!meta || meta.network_id !== get().graph.id) return
      scheduleBackendExposureSync(get, set)
    })()
  },
  resetToDefaults: () => {
    const freshGraph = cloneGraph(SYNTH_METRO_16)
    const preset = getPresetById(DEFAULT_PRESET_ID)
    const freshCond = cloneConditions(preset.conditions)
    const computed = recompute(
      freshGraph,
      freshCond,
      DEFAULT_MODEL_CONFIG.exposureMode,
      DEFAULT_MODEL_CONFIG.aggregatorMode,
    )
    const cone = getUpstreamCone(freshGraph, 'OPS-01')
    set((s) => ({
      graph: freshGraph,
      presetId: preset.id,
      conditions: freshCond,
      exposureMode: DEFAULT_MODEL_CONFIG.exposureMode,
      aggregatorMode: DEFAULT_MODEL_CONFIG.aggregatorMode,
      exposureSummary: computed.exposureSummary,
      propagationSchedule: computed.propagationSchedule,
      selectedNodeId: 'OPS-01',
      selectedEdgeId: null,
      activeConeNodeIds: cone.nodeIds,
      activeConeEdgeIds: cone.edgeIds,
      propagationPlaying: true,
      propagationLayer: 5,
      animationSpeed: 1,
      replayCounter: s.replayCounter + 1,
      visibleLayers: { 1: true, 2: true, 3: true, 4: true, 5: true },
      cameraPreset: 'isometric',
      cameraTrigger: s.cameraTrigger + 1,
      cameraFocus: { kind: 'preset', preset: 'isometric', seq: s.cameraFocus.seq + 1 },
      workflowStep: 4,
    }))
    scheduleBackendExposureSync(get, set)
  },
}))
