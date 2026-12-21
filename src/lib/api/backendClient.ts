import type { BayesianNetworkSpec } from '../../data/bayesianCpts'
import type {
  AggregatorMode,
  ComponentState,
  ExposureMode,
  MetroGraph,
  NodeCondition,
  NodeStateDistribution,
} from '../../types/graph'
import type { InterventionAction } from '../../types/scenario'
import type {
  BayesianResult,
  GraphExposureSummary,
  InterventionRankingResult,
  MonteCarloResult,
  NodeExposureResult,
  ParentContribution,
} from '../../types/simulation'
import type { BayesianSensitivityPoint } from '../math/bayesian'
import type { ValidationSuiteReport } from '../math/validation'
import {
  computeBayesianPosterior,
  computeBayesianPriorSensitivity,
  computeGraphExposure,
  rankInterventions,
  runMonteCarloSimulation,
  runValidationSuite,
  validateDag,
} from '../math'

const DEFAULT_TIMEOUT_MS = 3500
const HEALTH_CACHE_TTL_OK_MS = 15_000
const HEALTH_CACHE_TTL_FAIL_MS = 10_000

export function resolveApiBaseUrl(): string {
  const envUrl = import.meta.env?.VITE_NEXUS_API_URL as string | undefined
  if (envUrl && envUrl.trim().length > 0) {
    return envUrl.trim().replace(/\/+$/, '')
  }
  if (typeof window !== 'undefined' && window.location) {
    const { hostname, port } = window.location
    if (
      (hostname === 'localhost' || hostname === '127.0.0.1') &&
      (port === '5173' || port === '4173')
    ) {
      return ''
    }
    if (hostname === 'localhost' || hostname === '127.0.0.1') {
      return `http://${hostname}:8000`
    }
  }
  return 'http://127.0.0.1:8000'
}

export interface ApiMeta {
  data_provenance: 'synthetic_research_prototype'
  disclaimer: string
}

export interface HealthResponse extends ApiMeta {
  status: string
  service: string
  version: string
  network_id: string
  node_count: number
  edge_count: number
}

export interface ApiNodeConditionPayload {
  score: number
  degraded_probability?: number
  distribution?: NodeStateDistribution
  provenance: NodeCondition['provenance']
}

export interface ApiGraphPayload {
  id: string
  name: string
  description: string
  nodes: Array<{
    id: string
    label: string
    short_label: string
    subsystem: MetroGraph['nodes'][number]['subsystem']
    layer: MetroGraph['nodes'][number]['layer']
    position: { x: number; y: number; z: number }
    criticality_weight: number
    description: string
    provenance: MetroGraph['nodes'][number]['provenance']
  }>
  edges: Array<{
    id: string
    source: string
    target: string
    weight: number
    rationale: string
    provenance: MetroGraph['edges'][number]['provenance']
  }>
}

export interface ApiGraphResponse extends ApiMeta {
  network_id: string
  top_level_ops_node_id: string
  graph: ApiGraphPayload
  subsystems: Array<{ id: string; label: string; layer: number; color: string; y: number }>
  presets: Array<{ id: string; name: string; short_name: string }>
}

export interface ApiGraphValidationResponse extends ApiMeta {
  is_valid_dag: boolean
  node_count: number
  edge_count: number
  topological_order: string[]
  cycle_node_ids: string[]
  dangling_edge_ids: string[]
  duplicate_node_ids: string[]
  duplicate_edge_ids: string[]
}

interface ApiNodeExposure {
  node_id: string
  x_i: number
  E_j: number
  R_j: number
  baseline_rank: number
  nexus_rank: number
  rank_shift: number
  contributions: Array<{
    edge_id: string
    source_id: string
    source_label: string
    weight: number
    effective_upstream: number
    marginal_contribution: number
  }>
}

interface ApiExposureResponse extends ApiMeta {
  network_id: string
  preset_id: string | null
  exposure_mode: ExposureMode
  aggregator_mode: AggregatorMode
  system_exposure: number
  nodes: Record<string, ApiNodeExposure>
  ordered_by_nexus: ApiNodeExposure[]
  ordered_by_baseline: ApiNodeExposure[]
}

interface ApiBayesianResponse extends ApiMeta {
  spec_id: string
  target_event_label: string
  prior_t: number
  likelihood_given_t: number
  likelihood_given_not_t: number
  evidence_probability: number
  posterior_t: number
  evidence: Record<string, ComponentState>
  sensitivity_curve: Array<{ prior_t: number; posterior_t: number }>
}

interface ApiMonteCarloResponse extends ApiMeta {
  network_id: string
  prng: string
  trials: number
  seed: number
  threshold_tau: number
  exposure_mode: ExposureMode
  aggregator_mode: AggregatorMode
  mean_exposure: number
  std_dev: number
  exceedance_count: number
  exceedance_probability: number
  percentiles: { p5: number; p50: number; p90: number; p95: number }
  histogram: Array<{ bin_start: number; bin_end: number; label: string; count: number; exceeds_tau: boolean }>
  convergence: Array<{ trial: number; running_mean: number }>
  runtime_ms: number
}

export interface ScenarioCompareResult {
  summaryA: GraphExposureSummary
  summaryB: GraphExposureSummary
  deltaSystemExposure: number
  nodeDeltas: Array<{
    nodeId: string
    xA: number
    xB: number
    rA: number
    rB: number
    deltaR: number
    rankA: number
    rankB: number
  }>
  presetMatrix: Array<{
    id: string
    name: string
    fullName: string
    singleSys: number
    cascadeSys: number
    topNode: string
    topR: number
    maxShift: number
    elevatedCount: number
  }>
  source: 'backend' | 'local_fallback'
}

interface ApiScenarioCompareResponse extends ApiMeta {
  exposure_mode: ExposureMode
  aggregator_mode: AggregatorMode
  label_a: string
  label_b: string
  summary_a: ApiExposureResponse
  summary_b: ApiExposureResponse
  delta_system_exposure: number
  node_deltas: Array<{
    node_id: string
    x_a: number
    x_b: number
    r_a: number
    r_b: number
    delta_r: number
    rank_a: number
    rank_b: number
  }>
  preset_matrix: Array<{
    id: string
    name: string
    full_name: string
    single_hop_system_exposure: number
    cascade_system_exposure: number
    top_node_id: string
    top_node_exposure: number
    max_rank_shift: number
    elevated_count: number
  }> | null
}

interface ApiValidationResponse extends ApiMeta {
  exposure_mode: ExposureMode
  aggregator_mode: AggregatorMode
  scenarios: Array<{
    preset_id: string
    preset_name: string
    planted_target_node_ids: string[]
    baseline_top3_hits: number
    nexus_top3_hits: number
    baseline_top5_hits: number
    nexus_top5_hits: number
    target_count: number
    target_details: Array<{
      node_id: string
      baseline_rank: number
      nexus_rank: number
      rank_shift: number
      local_score: number
      combined_exposure: number
    }>
    runtime_ms: number
  }>
  sensitivity_sweep: Array<{
    perturbation_factor: number
    label: string
    system_exposure: number
    delta_from_nominal: number
    top_node_id: string
    top_node_exposure: number
  }>
  total_runtime_ms: number
  executed_at_iso: string
}

interface ApiInterventionRankResponse extends ApiMeta {
  network_id: string
  preset_id: string | null
  exposure_mode: ExposureMode
  aggregator_mode: AggregatorMode
  method: 'deterministic' | 'monte_carlo_paired'
  rankings: Array<{
    action_id: string
    title: string
    target_type: 'node' | 'edge' | 'composite'
    effort: number
    exposure_before: number
    exposure_after: number
    exposure_reduction: number
    priority_score: number
    method: 'deterministic' | 'monte_carlo_paired'
    caveat: string
  }>
}

export interface BackendResult<T> {
  data: T
  source: 'backend' | 'local_fallback'
}

// ---- Serialization / Mapping Helpers ----

export function serializeGraph(graph: MetroGraph): ApiGraphPayload {
  return {
    id: graph.id,
    name: graph.name,
    description: graph.description,
    nodes: graph.nodes.map((n) => ({
      id: n.id,
      label: n.label,
      short_label: n.shortLabel,
      subsystem: n.subsystem,
      layer: n.layer,
      position: { x: n.position.x, y: n.position.y, z: n.position.z },
      criticality_weight: n.criticalityWeight,
      description: n.description,
      provenance: n.provenance,
    })),
    edges: graph.edges.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      weight: e.weight,
      rationale: e.rationale,
      provenance: e.provenance,
    })),
  }
}

export function serializeConditions(
  conditions: Record<string, NodeCondition>,
): Record<string, ApiNodeConditionPayload> {
  const out: Record<string, ApiNodeConditionPayload> = {}
  for (const [id, c] of Object.entries(conditions)) {
    out[id] = {
      score: c.score,
      degraded_probability: c.degradedProbability,
      distribution: { ...c.distribution },
      provenance: c.provenance,
    }
  }
  return out
}

function mapNodeExposure(raw: ApiNodeExposure): NodeExposureResult {
  const contributions: ParentContribution[] = raw.contributions.map((c) => ({
    edgeId: c.edge_id,
    sourceId: c.source_id,
    sourceLabel: c.source_label,
    weight: c.weight,
    effectiveUpstream: c.effective_upstream,
    marginalContribution: c.marginal_contribution,
  }))
  return {
    nodeId: raw.node_id,
    localScore: raw.x_i,
    incomingExposure: raw.E_j,
    combinedExposure: raw.R_j,
    baselineRank: raw.baseline_rank,
    nexusRank: raw.nexus_rank,
    rankShift: raw.rank_shift,
    contributions,
  }
}

function mapExposureResponse(raw: ApiExposureResponse): GraphExposureSummary {
  const nodes: Record<string, NodeExposureResult> = {}
  for (const [id, nodeRaw] of Object.entries(raw.nodes)) {
    nodes[id] = mapNodeExposure(nodeRaw)
  }
  return {
    mode: raw.exposure_mode,
    aggregator: raw.aggregator_mode,
    systemExposure: raw.system_exposure,
    nodes,
    orderedByNexus: raw.ordered_by_nexus.map(mapNodeExposure),
    orderedByBaseline: raw.ordered_by_baseline.map(mapNodeExposure),
  }
}

// ---- Health Cache & Low-Level Fetch ----

let healthCache: { ok: boolean; checkedAt: number; payload?: HealthResponse } | null = null
let inFlightHealth: Promise<HealthResponse | null> | null = null

export function resetBackendHealthCache(): void {
  healthCache = null
  inFlightHealth = null
}

async function fetchJson<T>(
  path: string,
  init: RequestInit = {},
  timeoutMs = DEFAULT_TIMEOUT_MS,
  externalSignal?: AbortSignal,
): Promise<T> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const onExternalAbort = () => controller.abort()
  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timer)
      throw new DOMException('Aborted', 'AbortError')
    }
    externalSignal.addEventListener('abort', onExternalAbort, { once: true })
  }

  try {
    const url = `${resolveApiBaseUrl()}${path}`
    const headers: Record<string, string> = {
      ...((init.headers as Record<string, string> | undefined) ?? {}),
    }
    if (init.body !== undefined && !Object.keys(headers).some((k) => k.toLowerCase() === 'content-type')) {
      headers['Content-Type'] = 'application/json'
    }
    const response = await fetch(url, {
      ...init,
      headers,
      signal: controller.signal,
    })
    if (!response.ok) {
      throw new Error(`NEXUS-X API HTTP ${response.status} on ${path}`)
    }
    return (await response.json()) as T
  } finally {
    clearTimeout(timer)
    externalSignal?.removeEventListener('abort', onExternalAbort)
  }
}

// ---- Endpoint 1: GET /health ----

export async function checkBackendHealth(forceRefresh = false): Promise<HealthResponse | null> {
  const now = Date.now()
  if (!forceRefresh && healthCache) {
    const ttl = healthCache.ok ? HEALTH_CACHE_TTL_OK_MS : HEALTH_CACHE_TTL_FAIL_MS
    if (now - healthCache.checkedAt < ttl) {
      return healthCache.ok ? (healthCache.payload ?? null) : null
    }
  }

  if (inFlightHealth && !forceRefresh) {
    return inFlightHealth
  }

  inFlightHealth = (async () => {
    try {
      const payload = await fetchJson<HealthResponse>('/health', { method: 'GET' }, 1800)
      if (payload.status === 'ok' && payload.data_provenance === 'synthetic_research_prototype') {
        healthCache = { ok: true, checkedAt: Date.now(), payload }
        return payload
      }
      healthCache = { ok: false, checkedAt: Date.now() }
      return null
    } catch {
      healthCache = { ok: false, checkedAt: Date.now() }
      return null
    } finally {
      inFlightHealth = null
    }
  })()

  return inFlightHealth
}

async function ensureBackendOnline(forceRefresh = false): Promise<boolean> {
  const health = await checkBackendHealth(forceRefresh)
  return health !== null
}

// ---- Endpoint 2: GET /api/v1/graph ----

export async function fetchGraphMetadata(
  signal?: AbortSignal,
): Promise<ApiGraphResponse | null> {
  if (!(await ensureBackendOnline())) return null
  try {
    return await fetchJson<ApiGraphResponse>('/api/v1/graph', { method: 'GET' }, DEFAULT_TIMEOUT_MS, signal)
  } catch {
    return null
  }
}

// ---- Endpoint 3: POST /api/v1/graph/validate ----

export async function validateGraphWithFallback(
  graph: MetroGraph,
  signal?: AbortSignal,
): Promise<BackendResult<{ isValidDag: boolean; topologicalOrder: string[]; cycleNodeIds: string[] }>> {
  const localFallback = () => {
    const res = validateDag(graph)
    return {
      data: {
        isValidDag: res.isValidDag,
        topologicalOrder: res.topologicalOrder,
        cycleNodeIds: res.cycleNodeIds,
      },
      source: 'local_fallback' as const,
    }
  }

  if (!(await ensureBackendOnline())) return localFallback()
  try {
    const serialized = serializeGraph(graph)
    const raw = await fetchJson<ApiGraphValidationResponse>(
      '/api/v1/graph/validate',
      {
        method: 'POST',
        body: JSON.stringify({ nodes: serialized.nodes, edges: serialized.edges }),
      },
      DEFAULT_TIMEOUT_MS,
      signal,
    )
    return {
      data: {
        isValidDag: raw.is_valid_dag,
        topologicalOrder: raw.topological_order,
        cycleNodeIds: raw.cycle_node_ids,
      },
      source: 'backend',
    }
  } catch {
    return localFallback()
  }
}

// ---- Endpoint 4: POST /api/v1/exposure ----

export async function computeExposureWithFallback(
  params: {
    graph: MetroGraph
    conditions: Record<string, NodeCondition>
    exposureMode: ExposureMode
    aggregatorMode: AggregatorMode
    presetId?: string | null
  },
  signal?: AbortSignal,
): Promise<BackendResult<GraphExposureSummary>> {
  const localFallback = () => ({
    data: computeGraphExposure(
      params.graph,
      params.conditions,
      params.exposureMode,
      params.aggregatorMode,
    ),
    source: 'local_fallback' as const,
  })

  if (!(await ensureBackendOnline())) return localFallback()
  try {
    const raw = await fetchJson<ApiExposureResponse>(
      '/api/v1/exposure',
      {
        method: 'POST',
        body: JSON.stringify({
          graph: serializeGraph(params.graph),
          conditions: serializeConditions(params.conditions),
          exposure_mode: params.exposureMode,
          aggregator_mode: params.aggregatorMode,
          preset_id: params.presetId ?? null,
        }),
      },
      DEFAULT_TIMEOUT_MS,
      signal,
    )
    return { data: mapExposureResponse(raw), source: 'backend' }
  } catch {
    return localFallback()
  }
}

// ---- Endpoint 5: POST /api/v1/bayesian/posterior ----

export async function computeBayesianWithFallback(
  params: {
    spec: BayesianNetworkSpec
    evidence: Partial<Record<string, ComponentState>>
    sensitivitySteps?: number
  },
  signal?: AbortSignal,
): Promise<BackendResult<{ result: BayesianResult; sensitivityCurve: BayesianSensitivityPoint[] }>> {
  const steps = params.sensitivitySteps ?? 15
  const localFallback = () => ({
    data: {
      result: computeBayesianPosterior(params.spec, params.evidence),
      sensitivityCurve: computeBayesianPriorSensitivity(params.spec, params.evidence, steps),
    },
    source: 'local_fallback' as const,
  })

  if (!(await ensureBackendOnline())) return localFallback()

  // Backend strictly enforces CPT row sums == 1 ± 1e-6. When a user is midway through
  // editing raw CPT inputs in the table, fall back seamlessly to the normalizing TS engine.
  const rowsValid = params.spec.evidenceNodes.every((n) => {
    const sumT = n.likelihoodGivenT.normal + n.likelihoodGivenT.degraded + n.likelihoodGivenT.failed
    const sumNT =
      n.likelihoodGivenNotT.normal + n.likelihoodGivenNotT.degraded + n.likelihoodGivenNotT.failed
    return Math.abs(sumT - 1) <= 1e-6 && Math.abs(sumNT - 1) <= 1e-6
  })
  if (!rowsValid) return localFallback()

  const cleanEvidence: Record<string, ComponentState> = {}
  for (const [k, v] of Object.entries(params.evidence)) {
    if (v) cleanEvidence[k] = v
  }

  try {
    const raw = await fetchJson<ApiBayesianResponse>(
      '/api/v1/bayesian/posterior',
      {
        method: 'POST',
        body: JSON.stringify({
          evidence: cleanEvidence,
          prior_t: params.spec.priorT,
          sensitivity_steps: steps,
          custom_cpt: {
            id: params.spec.id,
            target_event_id: params.spec.targetEventId,
            target_event_label: params.spec.targetEventLabel,
            description: params.spec.description,
            prior_t: params.spec.priorT,
            evidence_nodes: params.spec.evidenceNodes.map((en) => ({
              node_id: en.nodeId,
              label: en.label,
              subsystem_label: en.subsystemLabel,
              likelihood_given_t: { ...en.likelihoodGivenT },
              likelihood_given_not_t: { ...en.likelihoodGivenNotT },
            })),
          },
        }),
      },
      DEFAULT_TIMEOUT_MS,
      signal,
    )
    return {
      data: {
        result: {
          targetEventLabel: raw.target_event_label,
          priorT: raw.prior_t,
          likelihoodGivenT: raw.likelihood_given_t,
          likelihoodGivenNotT: raw.likelihood_given_not_t,
          evidenceProbability: raw.evidence_probability,
          posteriorT: raw.posterior_t,
          evidence: raw.evidence,
        },
        sensitivityCurve: raw.sensitivity_curve.map((pt) => ({
          priorT: pt.prior_t,
          posteriorT: pt.posterior_t,
        })),
      },
      source: 'backend',
    }
  } catch {
    return localFallback()
  }
}

// ---- Endpoint 6: POST /api/v1/monte-carlo ----

export async function runMonteCarloViaBackend(
  params: {
    graph: MetroGraph
    conditions: Record<string, NodeCondition>
    trials: number
    seed: number
    thresholdTau: number
    exposureMode: ExposureMode
    aggregatorMode: AggregatorMode
  },
  forceHealthCheck = false,
  signal?: AbortSignal,
): Promise<MonteCarloResult | null> {
  if (!(await ensureBackendOnline(forceHealthCheck))) return null
  try {
    const raw = await fetchJson<ApiMonteCarloResponse>(
      '/api/v1/monte-carlo',
      {
        method: 'POST',
        body: JSON.stringify({
          graph: serializeGraph(params.graph),
          conditions: serializeConditions(params.conditions),
          trials: params.trials,
          seed: Math.max(0, Math.floor(params.seed)) >>> 0,
          threshold_tau: params.thresholdTau,
          exposure_mode: params.exposureMode,
          aggregator_mode: params.aggregatorMode,
        }),
      },
      12_000,
      signal,
    )
    return {
      trials: raw.trials,
      seed: raw.seed,
      thresholdTau: raw.threshold_tau,
      aggregator: raw.aggregator_mode,
      exposureMode: raw.exposure_mode,
      meanExposure: raw.mean_exposure,
      stdDev: raw.std_dev,
      exceedanceCount: raw.exceedance_count,
      exceedanceProbability: raw.exceedance_probability,
      percentiles: { ...raw.percentiles },
      samples: [],
      convergence: raw.convergence.map((pt) => ({
        trial: pt.trial,
        runningMean: pt.running_mean,
      })),
      histogram: raw.histogram.map((bin) => ({
        binStart: bin.bin_start,
        binEnd: bin.bin_end,
        label: bin.label,
        count: bin.count,
        exceedsTau: bin.exceeds_tau,
      })),
      runtimeMs: raw.runtime_ms,
    }
  } catch {
    return null
  }
}

export async function runMonteCarloWithFallback(
  params: {
    graph: MetroGraph
    conditions: Record<string, NodeCondition>
    trials: number
    seed: number
    thresholdTau: number
    exposureMode: ExposureMode
    aggregatorMode: AggregatorMode
  },
  signal?: AbortSignal,
): Promise<BackendResult<MonteCarloResult>> {
  const fromBackend = await runMonteCarloViaBackend(params, false, signal)
  if (fromBackend) {
    return { data: fromBackend, source: 'backend' }
  }
  return {
    data: runMonteCarloSimulation(params.graph, params.conditions, {
      trials: params.trials,
      seed: params.seed,
      thresholdTau: params.thresholdTau,
      exposureMode: params.exposureMode,
      aggregatorMode: params.aggregatorMode,
    }),
    source: 'local_fallback',
  }
}

// ---- Endpoint 7: POST /api/v1/scenarios/compare ----

export async function compareScenariosViaBackend(
  params: {
    graph: MetroGraph
    presetAId: string
    presetBId: string
    exposureMode: ExposureMode
    aggregatorMode: AggregatorMode
  },
  signal?: AbortSignal,
): Promise<ScenarioCompareResult | null> {
  if (!(await ensureBackendOnline())) return null
  try {
    const raw = await fetchJson<ApiScenarioCompareResponse>(
      '/api/v1/scenarios/compare',
      {
        method: 'POST',
        body: JSON.stringify({
          scenario_a: { preset_id: params.presetAId, graph: serializeGraph(params.graph) },
          scenario_b: { preset_id: params.presetBId, graph: serializeGraph(params.graph) },
          exposure_mode: params.exposureMode,
          aggregator_mode: params.aggregatorMode,
          include_preset_matrix: true,
        }),
      },
      DEFAULT_TIMEOUT_MS,
      signal,
    )
    return {
      summaryA: mapExposureResponse(raw.summary_a),
      summaryB: mapExposureResponse(raw.summary_b),
      deltaSystemExposure: raw.delta_system_exposure,
      nodeDeltas: raw.node_deltas.map((d) => ({
        nodeId: d.node_id,
        xA: d.x_a,
        xB: d.x_b,
        rA: d.r_a,
        rB: d.r_b,
        deltaR: d.delta_r,
        rankA: d.rank_a,
        rankB: d.rank_b,
      })),
      presetMatrix: (raw.preset_matrix ?? []).map((row) => ({
        id: row.id,
        name: row.name,
        fullName: row.full_name,
        singleSys: row.single_hop_system_exposure,
        cascadeSys: row.cascade_system_exposure,
        topNode: row.top_node_id,
        topR: row.top_node_exposure,
        maxShift: row.max_rank_shift,
        elevatedCount: row.elevated_count,
      })),
      source: 'backend',
    }
  } catch {
    return null
  }
}

// ---- Endpoint 8: POST /api/v1/scenarios/validate ----

export async function runValidationViaBackend(
  params: {
    exposureMode: ExposureMode
    aggregatorMode: AggregatorMode
    sensitivityPresetId?: string
  },
  forceHealthCheck = false,
  signal?: AbortSignal,
): Promise<ValidationSuiteReport | null> {
  if (!(await ensureBackendOnline(forceHealthCheck))) return null
  try {
    const raw = await fetchJson<ApiValidationResponse>(
      '/api/v1/scenarios/validate',
      {
        method: 'POST',
        body: JSON.stringify({
          exposure_mode: params.exposureMode,
          aggregator_mode: params.aggregatorMode,
          sensitivity_preset_id: params.sensitivityPresetId ?? 'hidden_interaction_pdf',
        }),
      },
      DEFAULT_TIMEOUT_MS,
      signal,
    )
    return {
      exposureMode: raw.exposure_mode,
      aggregatorMode: raw.aggregator_mode,
      scenarios: raw.scenarios.map((s) => ({
        presetId: s.preset_id,
        presetName: s.preset_name,
        plantedTargetNodeIds: s.planted_target_node_ids,
        baselineTop3Hits: s.baseline_top3_hits,
        nexusTop3Hits: s.nexus_top3_hits,
        baselineTop5Hits: s.baseline_top5_hits,
        nexusTop5Hits: s.nexus_top5_hits,
        targetCount: s.target_count,
        targetDetails: s.target_details.map((d) => ({
          nodeId: d.node_id,
          baselineRank: d.baseline_rank,
          nexusRank: d.nexus_rank,
          rankShift: d.rank_shift,
          localScore: d.local_score,
          combinedExposure: d.combined_exposure,
        })),
        runtimeMs: s.runtime_ms,
      })),
      sensitivitySweep: raw.sensitivity_sweep.map((w) => ({
        perturbationFactor: w.perturbation_factor,
        label: w.label,
        systemExposure: w.system_exposure,
        deltaFromNominal: w.delta_from_nominal,
        topNodeId: w.top_node_id,
        topNodeExposure: w.top_node_exposure,
      })),
      totalRuntimeMs: raw.total_runtime_ms,
      executedAtIso: raw.executed_at_iso,
    }
  } catch {
    return null
  }
}

export async function runValidationWithFallback(
  params: {
    graph: MetroGraph
    presets: Parameters<typeof runValidationSuite>[1]
    exposureMode: ExposureMode
    aggregatorMode: AggregatorMode
  },
  signal?: AbortSignal,
): Promise<BackendResult<ValidationSuiteReport>> {
  const fromBackend = await runValidationViaBackend(
    { exposureMode: params.exposureMode, aggregatorMode: params.aggregatorMode },
    false,
    signal,
  )
  if (fromBackend) return { data: fromBackend, source: 'backend' }
  return {
    data: runValidationSuite(
      params.graph,
      params.presets,
      params.exposureMode,
      params.aggregatorMode,
    ),
    source: 'local_fallback',
  }
}

// ---- Endpoint 9: POST /api/v1/interventions/rank ----

export async function rankInterventionsWithFallback(
  params: {
    graph: MetroGraph
    conditions: Record<string, NodeCondition>
    actions: InterventionAction[]
    exposureMode: ExposureMode
    aggregatorMode: AggregatorMode
    method?: 'deterministic' | 'monte_carlo_paired'
    effortOverrides?: Record<string, number>
  },
  signal?: AbortSignal,
): Promise<BackendResult<InterventionRankingResult[]>> {
  const method = params.method ?? 'deterministic'
  const localFallback = () => ({
    data: rankInterventions(params.graph, params.conditions, params.actions, {
      exposureMode: params.exposureMode,
      aggregatorMode: params.aggregatorMode,
      method,
      effortOverrides: params.effortOverrides,
    }),
    source: 'local_fallback' as const,
  })

  if (!(await ensureBackendOnline())) return localFallback()
  try {
    const raw = await fetchJson<ApiInterventionRankResponse>(
      '/api/v1/interventions/rank',
      {
        method: 'POST',
        body: JSON.stringify({
          graph: serializeGraph(params.graph),
          conditions: serializeConditions(params.conditions),
          action_ids: params.actions.map((a) => a.id),
          effort_overrides:
            params.effortOverrides && Object.keys(params.effortOverrides).length > 0
              ? params.effortOverrides
              : null,
          exposure_mode: params.exposureMode,
          aggregator_mode: params.aggregatorMode,
          method,
        }),
      },
      DEFAULT_TIMEOUT_MS,
      signal,
    )
    return {
      data: raw.rankings.map((item) => ({
        actionId: item.action_id,
        title: item.title,
        effort: item.effort,
        exposureBefore: item.exposure_before,
        exposureAfter: item.exposure_after,
        exposureReduction: item.exposure_reduction,
        priorityScore: item.priority_score,
        method: item.method,
      })),
      source: 'backend',
    }
  } catch {
    return localFallback()
  }
}
