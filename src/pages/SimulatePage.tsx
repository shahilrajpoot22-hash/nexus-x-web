import { useEffect, useMemo, useRef, useState } from 'react'
import { Download, Play, RotateCcw } from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { SYNTHETIC_BAYESIAN_SPEC } from '../data/bayesianCpts'
import type { BayesianNetworkSpec } from '../data/bayesianCpts'
import { INTERVENTION_ACTIONS } from '../data/interventions'
import { SCENARIO_PRESETS } from '../data/presets'
import {
  computeBayesianWithFallback,
  computeExposureWithFallback,
  rankInterventionsWithFallback,
  runMonteCarloViaBackend,
} from '../lib/api/backendClient'
import type { BayesianSensitivityPoint } from '../lib/math/bayesian'
import {
  computeBayesianPosterior,
  computeBayesianPriorSensitivity,
  computeGraphExposure,
  rankInterventions,
  runMonteCarloSimulation,
  validateBayesianSpec,
} from '../lib/math'
import type {
  MonteCarloWorkerRequest,
  MonteCarloWorkerResponse,
} from '../lib/workers/monteCarlo.worker'
import { useNexusStore } from '../store/useNexusStore'
import type { AggregatorMode, ComponentState } from '../types/graph'
import type {
  BayesianResult,
  GraphExposureSummary,
  InterventionRankingResult,
  MonteCarloResult,
} from '../types/simulation'
import { getRiskMeta } from '../utils/riskColor'
import { AnimatedCounter } from '../components/math/AnimatedCounter'
import { MathFormula } from '../components/math/MathFormula'

const TRIAL_OPTIONS = [500, 1000, 2000, 5000, 10000]

export default function SimulatePage() {
  const graph = useNexusStore((s) => s.graph)
  const presetId = useNexusStore((s) => s.presetId)
  const conditions = useNexusStore((s) => s.conditions)
  const aggregatorMode = useNexusStore((s) => s.aggregatorMode)
  const exposureMode = useNexusStore((s) => s.exposureMode)
  const exposureSummary = useNexusStore((s) => s.exposureSummary)
  const selectPreset = useNexusStore((s) => s.selectPreset)
  const setNodeConditionScore = useNexusStore((s) => s.setNodeConditionScore)
  const setAggregatorMode = useNexusStore((s) => s.setAggregatorMode)

  const complementaryMode =
    exposureMode === 'pdf_single_hop' ? 'cascade_extension' : 'pdf_single_hop'

  const graphAndCondKey = useMemo(() => {
    const edgeKey = graph.edges.map((e) => e.weight.toFixed(4)).join(',')
    const condKey = graph.nodes.map((n) => (conditions[n.id]?.score ?? 0).toFixed(4)).join(',')
    return `${graph.id}|${presetId}|${aggregatorMode}|${edgeKey}|${condKey}`
  }, [graph, presetId, aggregatorMode, conditions])

  // Reuse store exposureSummary for the active mode; fetch only the complementary mode
  const localComplementary = useMemo(
    () => computeGraphExposure(graph, conditions, complementaryMode, aggregatorMode),
    [graph, conditions, complementaryMode, aggregatorMode],
  )
  const compKey = `${graphAndCondKey}|${complementaryMode}`
  const [compOverride, setCompOverride] = useState<{
    key: string
    summary: GraphExposureSummary
  } | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(() => {
      void computeExposureWithFallback(
        { graph, conditions, exposureMode: complementaryMode, aggregatorMode, presetId },
        controller.signal,
      ).then((res) => {
        if (controller.signal.aborted || res.source !== 'backend') return
        setCompOverride({ key: compKey, summary: res.data })
      })
    }, 120)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [graph, conditions, complementaryMode, aggregatorMode, presetId, compKey])

  const complementarySummary =
    compOverride?.key === compKey ? compOverride.summary : localComplementary
  const singleHop = exposureMode === 'pdf_single_hop' ? exposureSummary : complementarySummary
  const cascade = exposureMode === 'cascade_extension' ? exposureSummary : complementarySummary

  const modeCompareData = useMemo(
    () =>
      singleHop.orderedByNexus.slice(0, 8).map((n) => ({
        node: n.nodeId,
        baseline: Number(n.localScore.toFixed(3)),
        singleHop: Number(n.combinedExposure.toFixed(3)),
        cascade: Number((cascade.nodes[n.nodeId]?.combinedExposure ?? 0).toFixed(3)),
      })),
    [singleHop, cascade],
  )

  // Bayesian Studio state (editable synthetic CPTs!)
  const [bayesSpec, setBayesSpec] = useState<BayesianNetworkSpec>(() =>
    structuredClone(SYNTHETIC_BAYESIAN_SPEC),
  )
  const [evidence, setEvidence] = useState<Partial<Record<string, ComponentState>>>({
    'PWR-03': 'degraded',
    'COM-02': 'degraded',
  })
  const [showCptEditor, setShowCptEditor] = useState(false)

  const cptValidation = useMemo(() => validateBayesianSpec(bayesSpec), [bayesSpec])
  const localBayesResult = useMemo(
    () => computeBayesianPosterior(bayesSpec, evidence),
    [bayesSpec, evidence],
  )
  const localBayesSensitivity = useMemo(
    () => computeBayesianPriorSensitivity(bayesSpec, evidence, 15),
    [bayesSpec, evidence],
  )
  const bayesKey = useMemo(
    () => JSON.stringify({ spec: bayesSpec, evidence }),
    [bayesSpec, evidence],
  )
  const [bayesOverride, setBayesOverride] = useState<{
    key: string
    result: BayesianResult
    sensitivityCurve: BayesianSensitivityPoint[]
  } | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(() => {
      void computeBayesianWithFallback(
        { spec: bayesSpec, evidence, sensitivitySteps: 15 },
        controller.signal,
      ).then((res) => {
        if (controller.signal.aborted || res.source !== 'backend') return
        setBayesOverride({
          key: bayesKey,
          result: res.data.result,
          sensitivityCurve: res.data.sensitivityCurve,
        })
      })
    }, 120)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [bayesSpec, evidence, bayesKey])

  const bayesResult = bayesOverride?.key === bayesKey ? bayesOverride.result : localBayesResult
  const bayesSensitivity =
    bayesOverride?.key === bayesKey ? bayesOverride.sensitivityCurve : localBayesSensitivity

  const bayesBarData = [
    { label: 'Prior P(T)', value: Number((bayesResult.priorT * 100).toFixed(2)), fill: '#3b82f6' },
    { label: 'Posterior P(T|e)', value: Number((bayesResult.posteriorT * 100).toFixed(2)), fill: '#22d3ee' },
  ]

  // Monte Carlo state (FastAPI backend first, automatic Web Worker / TS fallback)
  const [trialCount, setTrialCount] = useState(2000)
  const [seed, setSeed] = useState(20261222)
  const [thresholdTau, setThresholdTau] = useState(0.35)
  const [mcRunning, setMcRunning] = useState(false)
  const [mcProgress, setMcProgress] = useState(100)
  const [mcError, setMcError] = useState<string | null>(null)
  const [mcResult, setMcResult] = useState<MonteCarloResult | null>(null)

  const workerRef = useRef<Worker | null>(null)
  const mcAbortRef = useRef<AbortController | null>(null)
  const reqIdRef = useRef(0)

  const runMonteCarlo = async (forceHealthCheck = false) => {
    mcAbortRef.current?.abort()
    const controller = new AbortController()
    mcAbortRef.current = controller

    setMcError(null)
    setMcRunning(true)
    setMcProgress(28)
    const requestId = ++reqIdRef.current

    const options = {
      trials: trialCount,
      seed,
      thresholdTau,
      exposureMode,
      aggregatorMode,
    }

    const fromBackend = await runMonteCarloViaBackend(
      { graph, conditions, ...options },
      forceHealthCheck,
      controller.signal,
    )
    if (controller.signal.aborted || requestId !== reqIdRef.current) return
    if (fromBackend) {
      setMcResult(fromBackend)
      setMcProgress(100)
      setMcRunning(false)
      return
    }

    const runLocalSync = () => {
      try {
        const res = runMonteCarloSimulation(graph, conditions, options)
        setMcResult(res)
      } catch (err) {
        setMcError(err instanceof Error ? err.message : 'Simulation failed')
      } finally {
        setMcProgress(100)
        setMcRunning(false)
      }
    }

    if (typeof Worker !== 'undefined') {
      try {
        if (!workerRef.current) {
          workerRef.current = new Worker(
            new URL('../lib/workers/monteCarlo.worker.ts', import.meta.url),
            { type: 'module' },
          )
          workerRef.current.onmessage = (event: MessageEvent<MonteCarloWorkerResponse>) => {
            if (event.data.requestId !== reqIdRef.current) return
            if (event.data.error) {
              setMcError(event.data.error)
            } else if (event.data.result) {
              setMcResult(event.data.result)
            }
            setMcProgress(100)
            setMcRunning(false)
          }
          workerRef.current.onerror = () => {
            workerRef.current?.terminate()
            workerRef.current = null
            if (requestId !== reqIdRef.current) return
            runLocalSync()
          }
          workerRef.current.onmessageerror = () => {
            workerRef.current?.terminate()
            workerRef.current = null
            if (requestId !== reqIdRef.current) return
            runLocalSync()
          }
        }

        const payload: MonteCarloWorkerRequest = {
          requestId,
          graph,
          conditions,
          options,
        }
        workerRef.current.postMessage(payload)
        return
      } catch {
        workerRef.current?.terminate()
        workerRef.current = null
      }
    }

    // Direct synchronous fallback if Worker API is absent or blocked
    runLocalSync()
  }

  useEffect(() => {
    void runMonteCarlo()
    return () => {
      mcAbortRef.current?.abort()
      workerRef.current?.terminate()
      workerRef.current = null
    }
    // Run initial seeded simulation on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Top hypothetical interventions snapshot
  const localTopInterventions = useMemo(
    () =>
      rankInterventions(graph, conditions, INTERVENTION_ACTIONS, {
        exposureMode,
        aggregatorMode,
        method: 'deterministic',
      }).slice(0, 4),
    [graph, conditions, exposureMode, aggregatorMode],
  )
  const rankKey = `${graphAndCondKey}|${exposureMode}`
  const [topIntOverride, setTopIntOverride] = useState<{
    key: string
    items: InterventionRankingResult[]
  } | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(() => {
      void rankInterventionsWithFallback(
        {
          graph,
          conditions,
          actions: INTERVENTION_ACTIONS,
          exposureMode,
          aggregatorMode,
          method: 'deterministic',
        },
        controller.signal,
      ).then((res) => {
        if (controller.signal.aborted || res.source !== 'backend') return
        setTopIntOverride({ key: rankKey, items: res.data.slice(0, 4) })
      })
    }, 120)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [graph, conditions, exposureMode, aggregatorMode, rankKey])

  const topInterventions =
    topIntOverride?.key === rankKey ? topIntOverride.items : localTopInterventions

  const handleCptChange = (
    nodeId: string,
    branch: 'likelihoodGivenT' | 'likelihoodGivenNotT',
    state: ComponentState,
    rawVal: number,
  ) => {
    const val = Math.max(0, Math.min(1, Number.isFinite(rawVal) ? rawVal : 0))
    setBayesSpec((prev) => ({
      ...prev,
      evidenceNodes: prev.evidenceNodes.map((node) =>
        node.nodeId === nodeId
          ? { ...node, [branch]: { ...node[branch], [state]: val } }
          : node,
      ),
    }))
  }

  const exportSnapshot = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      disclaimer:
        'SYNTHETIC RESEARCH PROTOTYPE — All inputs, probabilities, and outputs are illustrative assumptions, not real UPMRC operational data.',
      networkId: graph.id,
      presetId,
      exposureMode,
      aggregatorMode,
      systemExposureSingleHop: singleHop.systemExposure,
      systemExposureCascade: cascade.systemExposure,
      bayesianPosterior: bayesResult,
      monteCarloSummary: mcResult
        ? {
            trials: mcResult.trials,
            seed: mcResult.seed,
            thresholdTau: mcResult.thresholdTau,
            meanExposure: mcResult.meanExposure,
            stdDev: mcResult.stdDev,
            exceedanceProbability: mcResult.exceedanceProbability,
            percentiles: mcResult.percentiles,
            runtimeMs: mcResult.runtimeMs,
          }
        : null,
    }
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `nexus-x-simulation-${presetId}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <main className="subpage">
      <header className="page-header" style={{ marginBottom: 0 }}>
        <span className="section-label">/simulate • Interactive Mathematical Laboratory</span>
        <h1 className="page-title">Simulation Studio</h1>
        <p className="page-lead">
          Explore Single-Hop vs. Multi-Hop exposure scores, update Bayesian posteriors with editable
          synthetic CPTs, and execute deterministic seeded Monte Carlo trials inside a Web Worker.
        </p>
      </header>

      <div className="notice-banner">
        <strong>Synthetic Assumptions Only:</strong> Every probability, CPT likelihood, and Monte
        Carlo exceedance estimate below is derived from illustrative synthetic parameters for
        offline demonstration — never real metro failure rates or certified safety predictions.
      </div>

      <div className="studio-grid">
        {/* Left Controls Sidebar */}
        <aside className="surface-card panel-stack" aria-label="Simulation scenario controls">
          <div>
            <label className="field-label" htmlFor="sim-preset-select">
              Active Scenario Preset
            </label>
            <select
              id="sim-preset-select"
              className="field-select"
              value={presetId}
              onChange={(e) => selectPreset(e.target.value)}
            >
              {SCENARIO_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.id === 'hidden_interaction_pdf'
                    ? 'Hidden Pair (PDF Hypothetical)'
                    : p.id === 'post_intervention_verification'
                      ? 'Post-Intervention Verification'
                      : p.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="field-label" htmlFor="sim-aggregator-select">
              System Aggregator (S_k)
            </label>
            <select
              id="sim-aggregator-select"
              className="field-select"
              value={aggregatorMode}
              onChange={(e) => setAggregatorMode(e.target.value as AggregatorMode)}
            >
              <option value="weighted_mean">Weighted Criticality Mean</option>
              <option value="peak_node">Peak Node Exposure</option>
              <option value="top_level_ops">Top-Level Ops Node (OPS-03)</option>
            </select>
          </div>

          <div>
            <div className="field-label-row">
              <span className="field-label" style={{ margin: 0 }}>
                Key Node Conditions (x_i)
              </span>
              <span className="provenance-chip">Live</span>
            </div>
            <div className="node-sliders-list" style={{ maxHeight: 330, marginTop: '0.5rem' }}>
              {graph.nodes.map((node) => {
                const score = conditions[node.id]?.score ?? 0
                return (
                  <div key={node.id} className="slider-row">
                    <div className="slider-row-head">
                      <span className="mono" style={{ fontSize: '0.73rem' }}>
                        {node.id}{' '}
                        <span style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-sans)' }}>
                          {node.shortLabel}
                        </span>
                      </span>
                      <span className="mono slider-val" style={{ color: getRiskMeta(score).color }}>
                        {score.toFixed(2)}
                      </span>
                    </div>
                    <input
                      id={`sim-slider-${node.id}`}
                      type="range"
                      min={0}
                      max={1}
                      step={0.01}
                      value={score}
                      className="nx-range"
                      aria-label={`Condition score for ${node.label}`}
                      onChange={(e) => setNodeConditionScore(node.id, parseFloat(e.target.value))}
                    />
                  </div>
                )
              })}
            </div>
          </div>

          <button id="btn-export-sim-json" type="button" className="btn-secondary" onClick={exportSnapshot}>
            <Download size={14} aria-hidden="true" />
            <span>Export JSON Snapshot</span>
          </button>
        </aside>

        {/* Right Main Analytics Column */}
        <div className="panel-stack">
          {/* KPI Comparison Strip */}
          <div className="kpi-row-4">
            <div className="kpi-card">
              <span className="kpi-card-label">PDF Single-Hop S_k</span>
              <AnimatedCounter value={singleHop.systemExposure} className="kpi-card-value" />
              <span className="kpi-card-note">Exact PDF §3.C</span>
            </div>
            <div className="kpi-card">
              <span className="kpi-card-label">Cascade Extension S_k</span>
              <AnimatedCounter value={cascade.systemExposure} className="kpi-card-value" />
              <span className="kpi-card-note">Multi-hop propagated</span>
            </div>
            <div className="kpi-card">
              <span className="kpi-card-label">Bayesian P(T | e)</span>
              <AnimatedCounter
                value={bayesResult.posteriorT * 100}
                decimals={1}
                suffix="%"
                className="kpi-card-value"
              />
              <span className="kpi-card-note">Prior {(bayesResult.priorT * 100).toFixed(1)}%</span>
            </div>
            <div className="kpi-card">
              <span className="kpi-card-label">MC Exceedance P(S≥τ)</span>
              <AnimatedCounter
                value={(mcResult?.exceedanceProbability ?? 0) * 100}
                decimals={1}
                suffix="%"
                className="kpi-card-value"
              />
              <span className="kpi-card-note">τ = {thresholdTau.toFixed(2)} (synthetic)</span>
            </div>
          </div>

          {/* Single-Hop vs Cascade Node Exposure Comparison */}
          <section className="surface-card">
            <div className="card-head">
              <div>
                <h2 className="card-title">Baseline vs. Single-Hop vs. Multi-Hop Cascade</h2>
                <p className="card-subtitle">
                  Top 8 nodes ranked by Exact PDF Single-Hop exposure R_j
                </p>
              </div>
              <span className="provenance-chip">Live Engine Output</span>
            </div>
            <div className="chart-box">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={modeCompareData} margin={{ top: 8, right: 16, left: -12, bottom: 4 }}>
                  <CartesianGrid stroke="rgba(148,163,184,0.12)" strokeDasharray="3 3" />
                  <XAxis dataKey="node" stroke="#94a3b8" fontSize={11} />
                  <YAxis domain={[0, 1]} stroke="#94a3b8" fontSize={11} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#070c1d',
                      border: '1px solid rgba(34,211,238,0.35)',
                      borderRadius: 8,
                      fontSize: 12,
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="baseline" name="Local x_i" fill="#475569" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="singleHop" name="PDF Single-Hop R_j" fill="#22d3ee" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="cascade" name="Cascade Ext. R_j" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* Bayesian Posterior Studio & CPT Editor */}
          <section className="surface-card">
            <div className="card-head">
              <div>
                <h2 className="card-title">Bayesian Posterior Reasoning (PDF §3.D)</h2>
                <p className="card-subtitle">
                  Toggle synthetic evidence states to update top-level event T in real time.
                </p>
              </div>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button
                  id="btn-toggle-cpt-editor"
                  type="button"
                  className="ctrl-icon-btn"
                  onClick={() => setShowCptEditor((v) => !v)}
                >
                  {showCptEditor ? 'Hide CPT Editor' : 'Edit Synthetic CPTs'}
                </button>
                <button
                  id="btn-reset-bayes"
                  type="button"
                  className="ctrl-icon-btn"
                  onClick={() => {
                    setBayesSpec(structuredClone(SYNTHETIC_BAYESIAN_SPEC))
                    setEvidence({ 'PWR-03': 'degraded', 'COM-02': 'degraded' })
                  }}
                >
                  <RotateCcw size={12} />
                </button>
              </div>
            </div>

            <div className="formula-box" style={{ marginBottom: 'var(--space-4)', padding: '0.85rem' }}>
              <MathFormula
                display
                tex={`P(T \\mid e) = \\frac{${bayesResult.likelihoodGivenT.toFixed(4)} \\times ${bayesResult.priorT.toFixed(2)}}{${bayesResult.evidenceProbability.toFixed(4)}} = ${bayesResult.posteriorT.toFixed(4)}`}
              />
            </div>

            <div className="two-col-grid" style={{ gap: 'var(--space-4)' }}>
              <div className="panel-stack" style={{ gap: '0.65rem' }}>
                <div className="slider-row">
                  <div className="slider-row-head">
                    <span className="field-label" style={{ margin: 0 }}>
                      Prior P(T) Assumption
                    </span>
                    <span className="mono slider-val">{bayesSpec.priorT.toFixed(2)}</span>
                  </div>
                  <input
                    id="bayes-prior-slider"
                    type="range"
                    min={0.02}
                    max={0.85}
                    step={0.01}
                    value={bayesSpec.priorT}
                    className="nx-range"
                    onChange={(e) =>
                      setBayesSpec((prev) => ({ ...prev, priorT: parseFloat(e.target.value) }))
                    }
                  />
                </div>

                {bayesSpec.evidenceNodes.map((node) => {
                  const selected = evidence[node.nodeId]
                  return (
                    <div key={node.nodeId} className="state-row">
                      <div className="slider-row-head" style={{ marginBottom: 0 }}>
                        <span style={{ fontSize: '0.8rem', fontWeight: 500 }}>
                          <span className="mono" style={{ color: 'var(--accent-cyan)' }}>
                            {node.nodeId}
                          </span>{' '}
                          {node.label}
                        </span>
                      </div>
                      <div className="state-btn-group">
                        {(
                          [
                            { id: undefined, label: 'None' },
                            { id: 'normal', label: 'Normal' },
                            { id: 'degraded', label: 'Degraded' },
                            { id: 'failed', label: 'Failed' },
                          ] as Array<{ id: ComponentState | undefined; label: string }>
                        ).map((opt) => (
                          <button
                            key={opt.label}
                            id={`bayes-${node.nodeId.toLowerCase()}-${opt.label.toLowerCase()}`}
                            type="button"
                            className="state-btn"
                            data-active={selected === opt.id}
                            onClick={() =>
                              setEvidence((prev) => ({ ...prev, [node.nodeId]: opt.id }))
                            }
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )
                })}
              </div>

              <div className="panel-stack" style={{ gap: 'var(--space-4)' }}>
                <div style={{ height: 150 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={bayesBarData} layout="vertical" margin={{ left: 16, right: 20 }}>
                      <CartesianGrid stroke="rgba(148,163,184,0.12)" strokeDasharray="3 3" />
                      <XAxis type="number" domain={[0, 100]} stroke="#94a3b8" fontSize={11} unit="%" />
                      <YAxis type="category" dataKey="label" stroke="#cbd5e1" fontSize={11} width={108} />
                      <Tooltip
                        formatter={(v) => [`${v}%`, 'Probability']}
                        contentStyle={{
                          backgroundColor: '#070c1d',
                          border: '1px solid rgba(34,211,238,0.35)',
                          borderRadius: 8,
                          fontSize: 12,
                        }}
                      />
                      <Bar dataKey="value" radius={[0, 4, 4, 0]}>
                        {bayesBarData.map((entry) => (
                          <Cell key={entry.label} fill={entry.fill} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                <div style={{ height: 155 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={bayesSensitivity} margin={{ left: -12, right: 12, top: 6 }}>
                      <CartesianGrid stroke="rgba(148,163,184,0.12)" strokeDasharray="3 3" />
                      <XAxis dataKey="priorT" stroke="#94a3b8" fontSize={10} />
                      <YAxis domain={[0, 1]} stroke="#94a3b8" fontSize={10} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#070c1d',
                          border: '1px solid rgba(34,211,238,0.35)',
                          borderRadius: 8,
                          fontSize: 12,
                        }}
                      />
                      <Line
                        type="monotone"
                        dataKey="posteriorT"
                        name="Posterior P(T|e)"
                        stroke="#22d3ee"
                        strokeWidth={2}
                        dot={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            {showCptEditor && (
              <div style={{ marginTop: 'var(--space-5)' }}>
                <div className="field-label-row" style={{ marginBottom: '0.5rem' }}>
                  <span className="field-label" style={{ margin: 0 }}>
                    Editable Synthetic Conditional Probability Tables
                  </span>
                  <span
                    className="provenance-chip"
                    style={{
                      color: cptValidation.isValid ? '#34d399' : '#fbbf24',
                      borderColor: cptValidation.isValid
                        ? 'rgba(52,211,153,0.35)'
                        : 'rgba(245,158,11,0.35)',
                    }}
                  >
                    {cptValidation.isValid ? 'Rows Normalized (Sum = 1)' : 'Auto-Normalized on Solve'}
                  </span>
                </div>
                <div className="data-table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Node</th>
                        <th>Branch</th>
                        <th>Normal</th>
                        <th>Degraded</th>
                        <th>Failed</th>
                      </tr>
                    </thead>
                    <tbody>
                      {bayesSpec.evidenceNodes.map((n) => (
                        <>
                          <tr key={`${n.nodeId}-t`}>
                            <td className="mono">{n.nodeId}</td>
                            <td>P(state | T)</td>
                            {(['normal', 'degraded', 'failed'] as ComponentState[]).map((st) => (
                              <td key={st}>
                                <input
                                  type="number"
                                  min={0}
                                  max={1}
                                  step={0.02}
                                  value={n.likelihoodGivenT[st]}
                                  onChange={(e) =>
                                    handleCptChange(
                                      n.nodeId,
                                      'likelihoodGivenT',
                                      st,
                                      parseFloat(e.target.value),
                                    )
                                  }
                                />
                              </td>
                            ))}
                          </tr>
                          <tr key={`${n.nodeId}-nt`}>
                            <td className="mono" style={{ color: 'var(--text-dim)' }}>
                              {n.nodeId}
                            </td>
                            <td>P(state | ¬T)</td>
                            {(['normal', 'degraded', 'failed'] as ComponentState[]).map((st) => (
                              <td key={st}>
                                <input
                                  type="number"
                                  min={0}
                                  max={1}
                                  step={0.02}
                                  value={n.likelihoodGivenNotT[st]}
                                  onChange={(e) =>
                                    handleCptChange(
                                      n.nodeId,
                                      'likelihoodGivenNotT',
                                      st,
                                      parseFloat(e.target.value),
                                    )
                                  }
                                />
                              </td>
                            ))}
                          </tr>
                        </>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>

          {/* Monte Carlo Simulation Lab */}
          <section className="surface-card">
            <div className="card-head">
              <div>
                <h2 className="card-title">Seeded Monte Carlo Simulation (PDF §3.E)</h2>
                <p className="card-subtitle">
                  Executed off the main thread in a Web Worker using deterministic Mulberry32 PRNG.
                </p>
              </div>
              <button
                id="btn-run-mc"
                type="button"
                className="btn-primary btn-compact"
                disabled={mcRunning}
                onClick={() => void runMonteCarlo(true)}
              >
                <Play size={13} aria-hidden="true" />
                <span>{mcRunning ? 'Running…' : 'Run Simulation'}</span>
              </button>
            </div>

            <div className="kpi-row-3" style={{ marginBottom: 'var(--space-4)' }}>
              <div>
                <label className="field-label" htmlFor="mc-trials">
                  Trial Count (N)
                </label>
                <select
                  id="mc-trials"
                  className="field-select"
                  value={trialCount}
                  onChange={(e) => setTrialCount(Number(e.target.value))}
                >
                  {TRIAL_OPTIONS.map((n) => (
                    <option key={n} value={n}>
                      {n.toLocaleString()} trials
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="field-label" htmlFor="mc-seed">
                  Random Seed
                </label>
                <input
                  id="mc-seed"
                  type="number"
                  className="field-select mono"
                  value={seed}
                  onChange={(e) => setSeed(Number(e.target.value) || 0)}
                />
              </div>
              <div>
                <div className="slider-row-head">
                  <label className="field-label" htmlFor="mc-tau" style={{ margin: 0 }}>
                    Threshold (τ)
                  </label>
                  <span className="mono slider-val">{thresholdTau.toFixed(2)}</span>
                </div>
                <input
                  id="mc-tau"
                  type="range"
                  min={0.1}
                  max={0.9}
                  step={0.01}
                  value={thresholdTau}
                  className="nx-range"
                  style={{ marginTop: '0.65rem' }}
                  onChange={(e) => setThresholdTau(parseFloat(e.target.value))}
                />
              </div>
            </div>

            {mcRunning && (
              <div className="progress-bar-track" aria-label="Simulation progress">
                <div className="progress-bar-fill" style={{ width: `${mcProgress}%` }} />
              </div>
            )}
            {mcError && <div className="notice-banner" style={{ marginTop: '0.75rem' }}>{mcError}</div>}

            {mcResult && (
              <>
                <div className="kpi-row-4" style={{ marginBlock: 'var(--space-4)' }}>
                  <div className="kpi-card">
                    <span className="kpi-card-label">Mean Exposure</span>
                    <AnimatedCounter value={mcResult.meanExposure} className="kpi-card-value" />
                    <span className="kpi-card-note">σ = {mcResult.stdDev.toFixed(3)}</span>
                  </div>
                  <div className="kpi-card">
                    <span className="kpi-card-label">Exceedance (S ≥ τ)</span>
                    <AnimatedCounter
                      value={mcResult.exceedanceProbability * 100}
                      decimals={1}
                      suffix="%"
                      className="kpi-card-value"
                    />
                    <span className="kpi-card-note">
                      {mcResult.exceedanceCount} / {mcResult.trials}
                    </span>
                  </div>
                  <div className="kpi-card">
                    <span className="kpi-card-label">P50 / P95</span>
                    <span className="kpi-card-value mono" style={{ fontSize: '1.15rem' }}>
                      {mcResult.percentiles.p50.toFixed(2)} / {mcResult.percentiles.p95.toFixed(2)}
                    </span>
                    <span className="kpi-card-note">P90: {mcResult.percentiles.p90.toFixed(3)}</span>
                  </div>
                  <div className="kpi-card">
                    <span className="kpi-card-label">Measured Runtime</span>
                    <span className="kpi-card-value mono" style={{ fontSize: '1.2rem' }}>
                      {mcResult.runtimeMs.toFixed(1)} ms
                    </span>
                    <span className="kpi-card-note">Seed {mcResult.seed}</span>
                  </div>
                </div>

                <div className="two-col-grid">
                  <div>
                    <span className="field-label" style={{ marginBottom: '0.4rem' }}>
                      Exposure Distribution (Histogram)
                    </span>
                    <div className="chart-box">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={mcResult.histogram} margin={{ left: -12, right: 8 }}>
                          <CartesianGrid stroke="rgba(148,163,184,0.12)" strokeDasharray="3 3" />
                          <XAxis dataKey="label" stroke="#94a3b8" fontSize={10} />
                          <YAxis stroke="#94a3b8" fontSize={10} />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: '#070c1d',
                              border: '1px solid rgba(34,211,238,0.35)',
                              borderRadius: 8,
                              fontSize: 12,
                            }}
                          />
                          <ReferenceLine x={thresholdTau.toFixed(2)} stroke="#f59e0b" strokeDasharray="4 4" />
                          <Bar dataKey="count" name="Trials" radius={[3, 3, 0, 0]}>
                            {mcResult.histogram.map((bin) => (
                              <Cell
                                key={bin.label}
                                fill={bin.binEnd > thresholdTau ? '#f97316' : '#2563eb'}
                              />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                  <div>
                    <span className="field-label" style={{ marginBottom: '0.4rem' }}>
                      Running-Mean Convergence
                    </span>
                    <div className="chart-box">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={mcResult.convergence} margin={{ left: -12, right: 8 }}>
                          <CartesianGrid stroke="rgba(148,163,184,0.12)" strokeDasharray="3 3" />
                          <XAxis dataKey="trial" stroke="#94a3b8" fontSize={10} />
                          <YAxis stroke="#94a3b8" fontSize={10} domain={['auto', 'auto']} />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: '#070c1d',
                              border: '1px solid rgba(34,211,238,0.35)',
                              borderRadius: 8,
                              fontSize: 12,
                            }}
                          />
                          <Line
                            type="monotone"
                            dataKey="runningMean"
                            name="Running Mean"
                            stroke="#22d3ee"
                            strokeWidth={2}
                            dot={false}
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </div>
              </>
            )}
          </section>

          {/* Intervention Priority Quick Snapshot */}
          <section className="surface-card">
            <div className="card-head">
              <div>
                <h2 className="card-title">Top Hypothetical Inspection Priorities (PDF §3.F)</h2>
                <p className="card-subtitle">
                  Ranked by modelled ΔE(S) / Effort(a) on the active scenario (does not authorise maintenance).
                </p>
              </div>
              <span className="provenance-chip">Deterministic</span>
            </div>
            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Rank</th>
                    <th>Action</th>
                    <th>ΔE(S)</th>
                    <th>Effort</th>
                    <th>Priority</th>
                  </tr>
                </thead>
                <tbody>
                  {topInterventions.map((item, idx) => (
                    <tr key={item.actionId}>
                      <td className="mono">#{idx + 1}</td>
                      <td>{item.title}</td>
                      <td className="mono" style={{ color: '#34d399' }}>
                        -{item.exposureReduction.toFixed(4)}
                      </td>
                      <td className="mono">{item.effort.toFixed(1)}</td>
                      <td className="mono" style={{ color: 'var(--accent-cyan)', fontWeight: 600 }}>
                        {item.priorityScore.toFixed(4)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>
    </main>
  )
}
