import type { AggregatorMode, ExposureMode, MetroGraph } from '../../types/graph'
import type { ScenarioPreset } from '../../types/scenario'
import { computeGraphExposure } from './exposure'
import { clampUnit } from './prng'

export interface ScenarioValidationResult {
  presetId: string
  presetName: string
  plantedTargetNodeIds: string[]
  baselineTop3Hits: number
  nexusTop3Hits: number
  baselineTop5Hits: number
  nexusTop5Hits: number
  targetCount: number
  targetDetails: Array<{
    nodeId: string
    baselineRank: number
    nexusRank: number
    rankShift: number
    localScore: number
    combinedExposure: number
  }>
  runtimeMs: number
}

export interface WeightSensitivityRow {
  perturbationFactor: number
  label: string
  systemExposure: number
  deltaFromNominal: number
  topNodeId: string
  topNodeExposure: number
}

export interface ValidationSuiteReport {
  exposureMode: ExposureMode
  aggregatorMode: AggregatorMode
  scenarios: ScenarioValidationResult[]
  sensitivitySweep: WeightSensitivityRow[]
  totalRuntimeMs: number
  executedAtIso: string
}

/**
 * Execute the 5-step synthetic validation plan described on PDF page 5:
 *   1. Evaluate planted interacting-fault scenarios.
 *   2. Compare component-only baseline vs. NEXUS-X rankings.
 *   3. Measure top-k capture (k = 3, 5) of planted downstream targets.
 *   4. Sweep edge weights (±20%, ±10%, nominal) for sensitivity.
 *   5. Record actual runtime using performance.now() (never fabricated).
 */
export function runValidationSuite(
  graph: MetroGraph,
  presets: ScenarioPreset[],
  exposureMode: ExposureMode = 'pdf_single_hop',
  aggregatorMode: AggregatorMode = 'weighted_mean',
  sensitivityPresetId = 'hidden_interaction_pdf',
): ValidationSuiteReport {
  const suiteStart = typeof performance !== 'undefined' ? performance.now() : Date.now()
  const plantedPresets = presets.filter((p) => p.isPlantedInteraction && p.plantedTargetNodeIds.length > 0)

  const scenarios: ScenarioValidationResult[] = plantedPresets.map((preset) => {
    const start = typeof performance !== 'undefined' ? performance.now() : Date.now()
    const summary = computeGraphExposure(graph, preset.conditions, exposureMode, aggregatorMode)
    const end = typeof performance !== 'undefined' ? performance.now() : Date.now()

    const targetDetails = preset.plantedTargetNodeIds.map((nodeId) => {
      const nodeRes = summary.nodes[nodeId]
      return {
        nodeId,
        baselineRank: nodeRes?.baselineRank ?? graph.nodes.length,
        nexusRank: nodeRes?.nexusRank ?? graph.nodes.length,
        rankShift: nodeRes?.rankShift ?? 0,
        localScore: nodeRes?.localScore ?? 0,
        combinedExposure: nodeRes?.combinedExposure ?? 0,
      }
    })

    return {
      presetId: preset.id,
      presetName: preset.name,
      plantedTargetNodeIds: preset.plantedTargetNodeIds,
      baselineTop3Hits: targetDetails.filter((t) => t.baselineRank <= 3).length,
      nexusTop3Hits: targetDetails.filter((t) => t.nexusRank <= 3).length,
      baselineTop5Hits: targetDetails.filter((t) => t.baselineRank <= 5).length,
      nexusTop5Hits: targetDetails.filter((t) => t.nexusRank <= 5).length,
      targetCount: targetDetails.length,
      targetDetails,
      runtimeMs: Math.max(0, end - start),
    }
  })

  // Step 4: Edge-weight sensitivity sweep on the selected planted scenario
  const targetPreset =
    presets.find((p) => p.id === sensitivityPresetId) ?? plantedPresets[0] ?? presets[0]
  const factors = [0.8, 0.9, 1.0, 1.1, 1.2]
  const nominalSummary = computeGraphExposure(
    graph,
    targetPreset.conditions,
    exposureMode,
    aggregatorMode,
  )

  const sensitivitySweep: WeightSensitivityRow[] = factors.map((factor) => {
    const perturbedGraph: MetroGraph = {
      ...graph,
      edges: graph.edges.map((e) => ({
        ...e,
        weight: clampUnit(e.weight * factor),
      })),
    }
    const res = computeGraphExposure(
      perturbedGraph,
      targetPreset.conditions,
      exposureMode,
      aggregatorMode,
    )
    const top = res.orderedByNexus[0]
    const pct = Math.round((factor - 1) * 100)
    return {
      perturbationFactor: factor,
      label: pct === 0 ? 'Nominal (0%)' : `${pct > 0 ? '+' : ''}${pct}% weights`,
      systemExposure: res.systemExposure,
      deltaFromNominal: res.systemExposure - nominalSummary.systemExposure,
      topNodeId: top?.nodeId ?? '',
      topNodeExposure: top?.combinedExposure ?? 0,
    }
  })

  const suiteEnd = typeof performance !== 'undefined' ? performance.now() : Date.now()

  return {
    exposureMode,
    aggregatorMode,
    scenarios,
    sensitivitySweep,
    totalRuntimeMs: Math.max(0, suiteEnd - suiteStart),
    executedAtIso: new Date().toISOString(),
  }
}
