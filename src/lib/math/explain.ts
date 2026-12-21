import type { ExposureMode, MetroGraph } from '../../types/graph'
import type { NodeExposureResult } from '../../types/simulation'

export interface NodeExplanation {
  nodeId: string
  headline: string
  summary: string
  modeNote: string
  assumptionNote: string
  topDrivers: Array<{
    sourceId: string
    sourceLabel: string
    marginalContribution: number
    weight: number
    effectiveUpstream: number
  }>
}

/**
 * Produce a transparent, plain-language explanation of why a node received its exposure
 * score, grounded strictly in computed leave-one-out marginal contributions C_{i -> j}.
 */
export function explainNodeExposure(
  graph: MetroGraph,
  result: NodeExposureResult,
  mode: ExposureMode,
): NodeExplanation {
  const node = graph.nodes.find((n) => n.id === result.nodeId)
  const nodeLabel = node?.label ?? result.nodeId
  const significantDrivers = result.contributions.filter((c) => c.marginalContribution >= 0.01)
  const topDrivers = significantDrivers.slice(0, 3)

  const fmt = (v: number) => v.toFixed(3)

  let headline: string
  if (result.rankShift >= 2) {
    headline = `Hidden elevated exposure: rose ${result.rankShift} ranks (Baseline #${result.baselineRank} → NEXUS-X #${result.nexusRank})`
  } else if (result.combinedExposure >= 0.55) {
    headline = `Elevated modelled exposure (${fmt(result.combinedExposure)}) driven by connected upstream conditions`
  } else if (result.combinedExposure >= 0.25) {
    headline = `Moderate modelled exposure (${fmt(result.combinedExposure)}) under synthetic assumptions`
  } else {
    headline = `Low modelled exposure (${fmt(result.combinedExposure)}) in current scenario`
  }

  let summary: string
  if (topDrivers.length === 0) {
    summary = `${nodeLabel} (${result.nodeId}) has minimal incoming dependency exposure (E = ${fmt(result.incomingExposure)}), so combined score R = ${fmt(result.combinedExposure)} reflects its local condition (x = ${fmt(result.localScore)}).`
  } else if (topDrivers.length === 1) {
    const d = topDrivers[0]
    summary = `${nodeLabel} (${result.nodeId}) has local condition x = ${fmt(result.localScore)} and incoming exposure E = ${fmt(result.incomingExposure)}, primarily driven by ${d.sourceLabel} (${d.sourceId}, ΔE = +${fmt(d.marginalContribution)} at weight w = ${d.weight.toFixed(2)}).`
  } else {
    const listText = topDrivers
      .map((d) => `${d.sourceLabel} (${d.sourceId}, ΔE = +${fmt(d.marginalContribution)})`)
      .join(', ')
    const driverLabel =
      significantDrivers.length > topDrivers.length
        ? `top ${topDrivers.length} of ${significantDrivers.length} contributing upstream components`
        : `${topDrivers.length} connected upstream components`
    summary = `${nodeLabel} (${result.nodeId}) has elevated combined exposure R = ${fmt(result.combinedExposure)} despite local condition x = ${fmt(result.localScore)} because ${driverLabel} contribute simultaneously: ${listText}.`
  }

  const modeNote =
    mode === 'pdf_single_hop'
      ? 'Computed using Exact PDF Single-Hop mode (direct parent local scores x_i).'
      : 'Computed using optional Multi-Hop Cascade Extension (propagated upstream exposures R_i).'

  const assumptionNote =
    'All dependency weights and condition scores are synthetic scenario assumptions, not measured operator telemetry or safety predictions.'

  return {
    nodeId: result.nodeId,
    headline,
    summary,
    modeNote,
    assumptionNote,
    topDrivers: topDrivers.map((d) => ({
      sourceId: d.sourceId,
      sourceLabel: d.sourceLabel,
      marginalContribution: d.marginalContribution,
      weight: d.weight,
      effectiveUpstream: d.effectiveUpstream,
    })),
  }
}
