import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SYNTHETIC_BAYESIAN_SPEC } from '../data/bayesianCpts'
import { INTERVENTION_ACTIONS } from '../data/interventions'
import { getPresetById, SCENARIO_PRESETS } from '../data/presets'
import { SYNTH_METRO_16 } from '../data/synthMetro16'
import {
  checkBackendHealth,
  compareScenariosViaBackend,
  computeBayesianWithFallback,
  computeExposureWithFallback,
  fetchGraphMetadata,
  rankInterventionsWithFallback,
  resetBackendHealthCache,
  runMonteCarloWithFallback,
  runValidationWithFallback,
  validateGraphWithFallback,
} from '../lib/api/backendClient'
import {
  computeBayesianPosterior,
  computeGraphExposure,
  rankInterventions,
  runMonteCarloSimulation,
} from '../lib/math'

const BASE_META = {
  data_provenance: 'synthetic_research_prototype' as const,
  disclaimer: 'Synthetic research prototype only.',
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function makeMockExposureResponse(
  presetId: string,
  exposureMode: 'pdf_single_hop' | 'cascade_extension',
  aggregatorMode: 'weighted_mean' | 'peak_node' | 'top_level_ops',
) {
  const preset = getPresetById(presetId)
  const local = computeGraphExposure(SYNTH_METRO_16, preset.conditions, exposureMode, aggregatorMode)
  const nodes: Record<string, unknown> = {}
  const mapNode = (n: (typeof local.orderedByNexus)[number]) => ({
    node_id: n.nodeId,
    x_i: n.localScore,
    E_j: n.incomingExposure,
    R_j: n.combinedExposure,
    baseline_rank: n.baselineRank,
    nexus_rank: n.nexusRank,
    rank_shift: n.rankShift,
    contributions: n.contributions.map((c) => ({
      edge_id: c.edgeId,
      source_id: c.sourceId,
      source_label: c.sourceLabel,
      weight: c.weight,
      effective_upstream: c.effectiveUpstream,
      marginal_contribution: c.marginalContribution,
    })),
  })
  for (const [id, node] of Object.entries(local.nodes)) {
    nodes[id] = mapNode(node)
  }
  return {
    ...BASE_META,
    network_id: SYNTH_METRO_16.id,
    preset_id: presetId,
    exposure_mode: exposureMode,
    aggregator_mode: aggregatorMode,
    system_exposure: local.systemExposure,
    nodes,
    ordered_by_nexus: local.orderedByNexus.map(mapNode),
    ordered_by_baseline: local.orderedByBaseline.map(mapNode),
  }
}

const HEALTH_OK = {
  ...BASE_META,
  status: 'ok',
  service: 'nexus-x-backend',
  version: '0.1.0',
  network_id: SYNTH_METRO_16.id,
  node_count: 16,
  edge_count: 27,
}

describe('backendClient', () => {
  beforeEach(() => {
    resetBackendHealthCache()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('caches healthy /health responses and respects failure backoff', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(jsonResponse(HEALTH_OK))
    vi.stubGlobal('fetch', fetchMock)

    const first = await checkBackendHealth()
    const second = await checkBackendHealth()
    expect(first?.status).toBe('ok')
    expect(second?.network_id).toBe('SYNTH-METRO-16')
    expect(fetchMock).toHaveBeenCalledTimes(1)

    resetBackendHealthCache()
    fetchMock.mockRejectedValueOnce(new Error('offline'))
    expect(await checkBackendHealth()).toBeNull()
    expect(await checkBackendHealth()).toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('covers GET /api/v1/graph and POST /api/v1/graph/validate with fallback', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/health')) return jsonResponse(HEALTH_OK)
      if (url.endsWith('/api/v1/graph')) {
        return jsonResponse({
          ...BASE_META,
          network_id: 'SYNTH-METRO-16',
          top_level_ops_node_id: 'OPS-03',
          graph: {
            id: SYNTH_METRO_16.id,
            name: SYNTH_METRO_16.name,
            description: SYNTH_METRO_16.description,
            nodes: [],
            edges: [],
          },
          subsystems: [],
          presets: [],
        })
      }
      if (url.endsWith('/api/v1/graph/validate')) {
        return jsonResponse({
          ...BASE_META,
          is_valid_dag: true,
          node_count: 16,
          edge_count: 27,
          topological_order: SYNTH_METRO_16.nodes.map((n) => n.id),
          cycle_node_ids: [],
          dangling_edge_ids: [],
          duplicate_node_ids: [],
          duplicate_edge_ids: [],
        })
      }
      return jsonResponse({ error: 'unexpected' }, 404)
    })
    vi.stubGlobal('fetch', fetchMock)

    const meta = await fetchGraphMetadata()
    expect(meta?.network_id).toBe('SYNTH-METRO-16')

    const valOk = await validateGraphWithFallback(SYNTH_METRO_16)
    expect(valOk.source).toBe('backend')
    expect(valOk.data.isValidDag).toBe(true)
    expect(valOk.data.topologicalOrder).toHaveLength(16)

    resetBackendHealthCache()
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('down')))
    const valFallback = await validateGraphWithFallback(SYNTH_METRO_16)
    expect(valFallback.source).toBe('local_fallback')
    expect(valFallback.data.isValidDag).toBe(true)
  })

  it('maps POST /api/v1/exposure and falls back on HTTP 500', async () => {
    const preset = getPresetById('hidden_interaction_pdf')
    const mockExp = makeMockExposureResponse('hidden_interaction_pdf', 'pdf_single_hop', 'weighted_mean')

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/health')) return jsonResponse(HEALTH_OK)
      if (url.endsWith('/api/v1/exposure')) return jsonResponse(mockExp)
      return jsonResponse({}, 404)
    })
    vi.stubGlobal('fetch', fetchMock)

    const res = await computeExposureWithFallback({
      graph: SYNTH_METRO_16,
      conditions: preset.conditions,
      exposureMode: 'pdf_single_hop',
      aggregatorMode: 'weighted_mean',
      presetId: preset.id,
    })
    expect(res.source).toBe('backend')
    expect(res.data.systemExposure).toBeCloseTo(mockExp.system_exposure, 6)
    expect(res.data.orderedByNexus[0].nodeId).toBe(mockExp.ordered_by_nexus[0].node_id)

    resetBackendHealthCache()
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        if (String(input).endsWith('/health')) return jsonResponse(HEALTH_OK)
        return jsonResponse({ detail: 'boom' }, 500)
      }),
    )
    const fallback = await computeExposureWithFallback({
      graph: SYNTH_METRO_16,
      conditions: preset.conditions,
      exposureMode: 'pdf_single_hop',
      aggregatorMode: 'weighted_mean',
    })
    expect(fallback.source).toBe('local_fallback')
    expect(fallback.data.systemExposure).toBeCloseTo(mockExp.system_exposure, 6)
  })

  it('maps POST /api/v1/bayesian/posterior and falls back when CPT rows are unnormalized', async () => {
    const evidence = { 'PWR-03': 'degraded' as const, 'COM-02': 'degraded' as const }
    const expected = computeBayesianPosterior(SYNTHETIC_BAYESIAN_SPEC, evidence)

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/health')) return jsonResponse(HEALTH_OK)
      if (url.endsWith('/api/v1/bayesian/posterior')) {
        return jsonResponse({
          ...BASE_META,
          spec_id: SYNTHETIC_BAYESIAN_SPEC.id,
          target_event_label: expected.targetEventLabel,
          prior_t: expected.priorT,
          likelihood_given_t: expected.likelihoodGivenT,
          likelihood_given_not_t: expected.likelihoodGivenNotT,
          evidence_probability: expected.evidenceProbability,
          posterior_t: expected.posteriorT,
          evidence,
          sensitivity_curve: [{ prior_t: 0.1, posterior_t: 0.3 }],
        })
      }
      return jsonResponse({}, 404)
    })
    vi.stubGlobal('fetch', fetchMock)

    const okRes = await computeBayesianWithFallback({
      spec: SYNTHETIC_BAYESIAN_SPEC,
      evidence,
      sensitivitySteps: 15,
    })
    expect(okRes.source).toBe('backend')
    expect(okRes.data.result.posteriorT).toBeCloseTo(expected.posteriorT, 6)
    expect(okRes.data.sensitivityCurve).toEqual([{ priorT: 0.1, posteriorT: 0.3 }])

    const callsBeforeUnnorm = fetchMock.mock.calls.length
    const dirtySpec = structuredClone(SYNTHETIC_BAYESIAN_SPEC)
    dirtySpec.evidenceNodes[0].likelihoodGivenT.normal = 0.99
    const dirtyRes = await computeBayesianWithFallback({ spec: dirtySpec, evidence })
    expect(dirtyRes.source).toBe('local_fallback')
    // Did not send unnormalized CPT rows to strict backend endpoint
    expect(fetchMock.mock.calls.length).toBe(callsBeforeUnnorm)
  })

  it('maps POST /api/v1/monte-carlo and falls back to local Mulberry32 when offline', async () => {
    const preset = getPresetById('hidden_interaction_pdf')
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/health')) return jsonResponse(HEALTH_OK)
      if (url.endsWith('/api/v1/monte-carlo')) {
        return jsonResponse({
          ...BASE_META,
          network_id: 'SYNTH-METRO-16',
          prng: 'PCG64',
          trials: 500,
          seed: 42,
          threshold_tau: 0.35,
          exposure_mode: 'pdf_single_hop',
          aggregator_mode: 'weighted_mean',
          mean_exposure: 0.3712,
          std_dev: 0.0922,
          exceedance_count: 298,
          exceedance_probability: 0.596,
          percentiles: { p5: 0.22, p50: 0.37, p90: 0.49, p95: 0.52 },
          histogram: [{ bin_start: 0.3, bin_end: 0.35, label: '0.30', count: 50, exceeds_tau: false }],
          convergence: [{ trial: 500, running_mean: 0.3712 }],
          runtime_ms: 4.5,
        })
      }
      return jsonResponse({}, 404)
    })
    vi.stubGlobal('fetch', fetchMock)

    const backendRes = await runMonteCarloWithFallback({
      graph: SYNTH_METRO_16,
      conditions: preset.conditions,
      trials: 500,
      seed: 42,
      thresholdTau: 0.35,
      exposureMode: 'pdf_single_hop',
      aggregatorMode: 'weighted_mean',
    })
    expect(backendRes.source).toBe('backend')
    expect(backendRes.data.meanExposure).toBeCloseTo(0.3712, 4)
    expect(backendRes.data.samples).toEqual([])

    resetBackendHealthCache()
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    const expectedLocal = runMonteCarloSimulation(SYNTH_METRO_16, preset.conditions, {
      trials: 100,
      seed: 42,
      thresholdTau: 0.35,
      exposureMode: 'pdf_single_hop',
      aggregatorMode: 'weighted_mean',
    })
    const localRes = await runMonteCarloWithFallback({
      graph: SYNTH_METRO_16,
      conditions: preset.conditions,
      trials: 100,
      seed: 42,
      thresholdTau: 0.35,
      exposureMode: 'pdf_single_hop',
      aggregatorMode: 'weighted_mean',
    })
    expect(localRes.source).toBe('local_fallback')
    expect(localRes.data.meanExposure).toBeCloseTo(expectedLocal.meanExposure, 10)
  })

  it('maps scenario compare, validation, and intervention rank endpoints with fallback', async () => {
    const mockA = makeMockExposureResponse('hidden_interaction_pdf', 'pdf_single_hop', 'weighted_mean')
    const mockB = makeMockExposureResponse(
      'post_intervention_verification',
      'pdf_single_hop',
      'weighted_mean',
    )
    const presetA = getPresetById('hidden_interaction_pdf')
    const expectedRankings = rankInterventions(
      SYNTH_METRO_16,
      presetA.conditions,
      INTERVENTION_ACTIONS,
      {
        exposureMode: 'pdf_single_hop',
        aggregatorMode: 'weighted_mean',
        method: 'deterministic',
      },
    )

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/health')) return jsonResponse(HEALTH_OK)
      if (url.endsWith('/api/v1/scenarios/compare')) {
        return jsonResponse({
          ...BASE_META,
          exposure_mode: 'pdf_single_hop',
          aggregator_mode: 'weighted_mean',
          label_a: 'A',
          label_b: 'B',
          summary_a: mockA,
          summary_b: mockB,
          delta_system_exposure: mockB.system_exposure - mockA.system_exposure,
          node_deltas: [
            {
              node_id: 'OPS-01',
              x_a: 0.25,
              x_b: 0.2,
              r_a: 0.6,
              r_b: 0.3,
              delta_r: -0.3,
              rank_a: 1,
              rank_b: 2,
            },
          ],
          preset_matrix: [
            {
              id: 'hidden_interaction_pdf',
              name: 'Hidden Pair',
              full_name: 'Hidden Pair (PDF Hypothetical)',
              single_hop_system_exposure: mockA.system_exposure,
              cascade_system_exposure: mockA.system_exposure + 0.05,
              top_node_id: 'OPS-01',
              top_node_exposure: 0.601,
              max_rank_shift: 6,
              elevated_count: 3,
            },
          ],
        })
      }
      if (url.endsWith('/api/v1/scenarios/validate')) {
        return jsonResponse({
          ...BASE_META,
          exposure_mode: 'pdf_single_hop',
          aggregator_mode: 'weighted_mean',
          scenarios: [
            {
              preset_id: 'hidden_interaction_pdf',
              preset_name: 'Hidden Pair',
              planted_target_node_ids: ['OPS-01'],
              baseline_top3_hits: 0,
              nexus_top3_hits: 1,
              baseline_top5_hits: 0,
              nexus_top5_hits: 1,
              target_count: 1,
              target_details: [],
              runtime_ms: 1.2,
            },
          ],
          sensitivity_sweep: [],
          total_runtime_ms: 3.4,
          executed_at_iso: '2026-12-21T00:00:00Z',
        })
      }
      if (url.endsWith('/api/v1/interventions/rank')) {
        return jsonResponse({
          ...BASE_META,
          network_id: 'SYNTH-METRO-16',
          preset_id: null,
          exposure_mode: 'pdf_single_hop',
          aggregator_mode: 'weighted_mean',
          method: 'deterministic',
          rankings: expectedRankings.map((r) => ({
            action_id: r.actionId,
            title: r.title,
            target_type: 'node',
            effort: r.effort,
            exposure_before: r.exposureBefore,
            exposure_after: r.exposureAfter,
            exposure_reduction: r.exposureReduction,
            priority_score: r.priorityScore,
            method: r.method,
            caveat: 'Synthetic assumption only',
          })),
        })
      }
      return jsonResponse({}, 404)
    })
    vi.stubGlobal('fetch', fetchMock)

    const cmp = await compareScenariosViaBackend({
      graph: SYNTH_METRO_16,
      presetAId: 'hidden_interaction_pdf',
      presetBId: 'post_intervention_verification',
      exposureMode: 'pdf_single_hop',
      aggregatorMode: 'weighted_mean',
    })
    expect(cmp?.source).toBe('backend')
    expect(cmp?.presetMatrix).toHaveLength(1)
    expect(cmp?.deltaSystemExposure).toBeCloseTo(mockB.system_exposure - mockA.system_exposure, 6)

    const val = await runValidationWithFallback({
      graph: SYNTH_METRO_16,
      presets: SCENARIO_PRESETS,
      exposureMode: 'pdf_single_hop',
      aggregatorMode: 'weighted_mean',
    })
    expect(val.source).toBe('backend')
    expect(val.data.totalRuntimeMs).toBeCloseTo(3.4, 3)

    const ranks = await rankInterventionsWithFallback({
      graph: SYNTH_METRO_16,
      conditions: presetA.conditions,
      actions: INTERVENTION_ACTIONS,
      exposureMode: 'pdf_single_hop',
      aggregatorMode: 'weighted_mean',
    })
    expect(ranks.source).toBe('backend')
    expect(ranks.data[0].actionId).toBe(expectedRankings[0].actionId)

    // Verify offline fallback returns null for compareScenariosViaBackend and local_fallback for validation & ranking
    resetBackendHealthCache()
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    expect(
      await compareScenariosViaBackend({
        graph: SYNTH_METRO_16,
        presetAId: 'hidden_interaction_pdf',
        presetBId: 'post_intervention_verification',
        exposureMode: 'pdf_single_hop',
        aggregatorMode: 'weighted_mean',
      }),
    ).toBeNull()

    const valLocal = await runValidationWithFallback({
      graph: SYNTH_METRO_16,
      presets: SCENARIO_PRESETS,
      exposureMode: 'pdf_single_hop',
      aggregatorMode: 'weighted_mean',
    })
    expect(valLocal.source).toBe('local_fallback')

    const rankLocal = await rankInterventionsWithFallback({
      graph: SYNTH_METRO_16,
      conditions: presetA.conditions,
      actions: INTERVENTION_ACTIONS,
      exposureMode: 'pdf_single_hop',
      aggregatorMode: 'weighted_mean',
    })
    expect(rankLocal.source).toBe('local_fallback')
    expect(rankLocal.data[0].priorityScore).toBeCloseTo(expectedRankings[0].priorityScore, 6)
  })
})
