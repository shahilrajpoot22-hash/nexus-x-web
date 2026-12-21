import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, Play, RotateCcw } from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts'
import { INTERVENTION_ACTIONS } from '../data/interventions'
import { SCENARIO_PRESETS, getPresetById } from '../data/presets'
import { SYNTH_METRO_16 } from '../data/synthMetro16'
import {
  compareScenariosViaBackend,
  rankInterventionsWithFallback,
  runValidationViaBackend,
} from '../lib/api/backendClient'
import type { ScenarioCompareResult } from '../lib/api/backendClient'
import {
  applyInterventionAction,
  computeGraphExposure,
  rankInterventions,
  runValidationSuite,
} from '../lib/math'
import type { ValidationSuiteReport } from '../lib/math/validation'
import { useNexusStore } from '../store/useNexusStore'
import type { ExposureMode } from '../types/graph'
import type { InterventionRankingResult } from '../types/simulation'
import { AnimatedCounter } from '../components/math/AnimatedCounter'
import { MathFormula } from '../components/math/MathFormula'

interface ScenariosPageProps {
  onNavigateExplorer: () => void
}

export default function ScenariosPage({ onNavigateExplorer }: ScenariosPageProps) {
  const graph = useNexusStore((s) => s.graph)
  const aggregatorMode = useNexusStore((s) => s.aggregatorMode)
  const applyGraphSnapshot = useNexusStore((s) => s.applyGraphSnapshot)

  const [presetAId, setPresetAId] = useState('hidden_interaction_pdf')
  const [presetBId, setPresetBId] = useState('post_intervention_verification')
  const [compareMode, setCompareMode] = useState<ExposureMode>('pdf_single_hop')
  const [effortOverrides, setEffortOverrides] = useState<Record<string, number>>({})
  const [validationRunKey, setValidationRunKey] = useState(0)

  const presetA = getPresetById(presetAId)
  const presetB = getPresetById(presetBId)

  const graphEdgeKey = useMemo(
    () => graph.edges.map((e) => `${e.id}:${e.weight.toFixed(4)}`).join(','),
    [graph.edges],
  )
  const isDefaultGraph = useMemo(
    () =>
      graph.edges.length === SYNTH_METRO_16.edges.length &&
      graph.edges.every(
        (e, i) =>
          e.id === SYNTH_METRO_16.edges[i].id &&
          Math.abs(e.weight - SYNTH_METRO_16.edges[i].weight) <= 1e-9,
      ),
    [graph.edges],
  )

  const localResA = useMemo(
    () => computeGraphExposure(graph, presetA.conditions, compareMode, aggregatorMode),
    [graph, presetA, compareMode, aggregatorMode],
  )
  const localResB = useMemo(
    () => computeGraphExposure(graph, presetB.conditions, compareMode, aggregatorMode),
    [graph, presetB, compareMode, aggregatorMode],
  )

  const compareKey = `${graphEdgeKey}|${presetAId}|${presetBId}|${compareMode}|${aggregatorMode}`
  const [compareOverride, setCompareOverride] = useState<{
    key: string
    data: ScenarioCompareResult
  } | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    void compareScenariosViaBackend(
      { graph, presetAId, presetBId, exposureMode: compareMode, aggregatorMode },
      controller.signal,
    ).then((res) => {
      if (controller.signal.aborted || !res) return
      setCompareOverride({ key: compareKey, data: res })
    })
    return () => controller.abort()
  }, [graph, presetAId, presetBId, compareMode, aggregatorMode, compareKey])

  const activeCompare = compareOverride?.key === compareKey ? compareOverride.data : null
  const resA = activeCompare ? activeCompare.summaryA : localResA
  const resB = activeCompare ? activeCompare.summaryB : localResB

  const deltaSystem = activeCompare
    ? activeCompare.deltaSystemExposure
    : resB.systemExposure - resA.systemExposure
  const maxNodeA = resA.orderedByNexus[0]
  const maxNodeB = resB.orderedByNexus[0]

  const nodeDiffData = useMemo(() => {
    if (activeCompare) {
      return activeCompare.nodeDeltas.map((d) => ({
        node: d.nodeId,
        scenarioA: Number(d.rA.toFixed(3)),
        scenarioB: Number(d.rB.toFixed(3)),
        delta: Number(d.deltaR.toFixed(3)),
      }))
    }
    return graph.nodes.map((node) => {
      const a = resA.nodes[node.id]?.combinedExposure ?? 0
      const b = resB.nodes[node.id]?.combinedExposure ?? 0
      return {
        node: node.id,
        scenarioA: Number(a.toFixed(3)),
        scenarioB: Number(b.toFixed(3)),
        delta: Number((b - a).toFixed(3)),
      }
    })
  }, [activeCompare, graph.nodes, resA, resB])

  const localPresetMatrix = useMemo(
    () =>
      SCENARIO_PRESETS.map((preset) => {
        const single = computeGraphExposure(graph, preset.conditions, 'pdf_single_hop', aggregatorMode)
        const cascade = computeGraphExposure(graph, preset.conditions, 'cascade_extension', aggregatorMode)
        const maxShift = single.orderedByNexus.reduce((m, n) => Math.max(m, n.rankShift), 0)
        return {
          id: preset.id,
          name: preset.shortName,
          fullName: preset.name,
          singleSys: single.systemExposure,
          cascadeSys: cascade.systemExposure,
          topNode: single.orderedByNexus[0]?.nodeId ?? '—',
          topR: single.orderedByNexus[0]?.combinedExposure ?? 0,
          maxShift,
          elevatedCount: single.orderedByNexus.filter((n) => n.combinedExposure >= 0.45).length,
        }
      }),
    [graph, aggregatorMode],
  )
  const allPresetMatrix =
    isDefaultGraph && activeCompare && activeCompare.presetMatrix.length > 0
      ? activeCompare.presetMatrix
      : localPresetMatrix

  // Intervention Priority & Pareto Analysis computed against Scenario A
  const localInterventionRankings = useMemo(
    () =>
      rankInterventions(graph, presetA.conditions, INTERVENTION_ACTIONS, {
        exposureMode: compareMode,
        aggregatorMode,
        method: 'deterministic',
        effortOverrides,
      }),
    [graph, presetA, compareMode, aggregatorMode, effortOverrides],
  )
  const effortKey = useMemo(() => JSON.stringify(effortOverrides), [effortOverrides])
  const rankKey = `${graphEdgeKey}|${presetAId}|${compareMode}|${aggregatorMode}|${effortKey}`
  const [rankOverride, setRankOverride] = useState<{
    key: string
    items: InterventionRankingResult[]
  } | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(() => {
      void rankInterventionsWithFallback(
        {
          graph,
          conditions: presetA.conditions,
          actions: INTERVENTION_ACTIONS,
          exposureMode: compareMode,
          aggregatorMode,
          method: 'deterministic',
          effortOverrides,
        },
        controller.signal,
      ).then((res) => {
        if (controller.signal.aborted || res.source !== 'backend') return
        setRankOverride({ key: rankKey, items: res.data })
      })
    }, 150)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [graph, presetA.conditions, compareMode, aggregatorMode, effortOverrides, rankKey])

  const interventionRankings =
    rankOverride?.key === rankKey ? rankOverride.items : localInterventionRankings

  const paretoData = useMemo(
    () =>
      interventionRankings.map((item) => ({
        name: item.title,
        actionId: item.actionId,
        effort: item.effort,
        reduction: Number(item.exposureReduction.toFixed(4)),
        priority: Number(item.priorityScore.toFixed(4)),
      })),
    [interventionRankings],
  )

  // Live PDF Page 5 Validation Suite
  const localValidationReport = useMemo(() => {
    void validationRunKey
    return runValidationSuite(graph, SCENARIO_PRESETS, compareMode, aggregatorMode)
  }, [graph, compareMode, aggregatorMode, validationRunKey])
  const validationKey = `${graphEdgeKey}|${compareMode}|${aggregatorMode}|${validationRunKey}`
  const [validationOverride, setValidationOverride] = useState<{
    key: string
    report: ValidationSuiteReport
  } | null>(null)

  useEffect(() => {
    if (!isDefaultGraph) return
    const controller = new AbortController()
    void runValidationViaBackend(
      { exposureMode: compareMode, aggregatorMode },
      validationRunKey > 0,
      controller.signal,
    ).then((report) => {
      if (controller.signal.aborted || !report) return
      setValidationOverride({ key: validationKey, report })
    })
    return () => controller.abort()
  }, [isDefaultGraph, compareMode, aggregatorMode, validationRunKey, validationKey])

  const validationReport =
    isDefaultGraph && validationOverride?.key === validationKey
      ? validationOverride.report
      : localValidationReport

  const handleApplyToLab = (actionId: string) => {
    const action = INTERVENTION_ACTIONS.find((a) => a.id === actionId)
    if (!action) return
    const next = applyInterventionAction(graph, presetA.conditions, action)
    applyGraphSnapshot(next.graph, next.conditions)
    onNavigateExplorer()
  }

  return (
    <main className="subpage">
      <header className="page-header" style={{ marginBottom: 0 }}>
        <span className="section-label">/scenarios • Comparative Risk &amp; Intervention Analysis</span>
        <h1 className="page-title">Scenario Comparison &amp; Interventions</h1>
        <p className="page-lead">
          Compare synthetic scenarios side by side, inspect diverging exposure deltas, evaluate
          hypothetical inspection actions on a Pareto effort-vs-reduction plane, and run the live
          PDF Page 5 validation benchmark.
        </p>
      </header>

      {/* Controls Bar */}
      <section className="surface-card">
        <div className="kpi-row-3">
          <div>
            <label className="field-label" htmlFor="compare-preset-a">
              Scenario A (Baseline / Reference)
            </label>
            <select
              id="compare-preset-a"
              className="field-select"
              value={presetAId}
              onChange={(e) => setPresetAId(e.target.value)}
            >
              {SCENARIO_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="field-label" htmlFor="compare-preset-b">
              Scenario B (Comparison Target)
            </label>
            <select
              id="compare-preset-b"
              className="field-select"
              value={presetBId}
              onChange={(e) => setPresetBId(e.target.value)}
            >
              {SCENARIO_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <span className="field-label">Exposure Mode</span>
            <div className="segmented-toggle" style={{ height: 38 }}>
              <button
                id="cmp-mode-single"
                type="button"
                className="seg-btn"
                data-active={compareMode === 'pdf_single_hop'}
                onClick={() => setCompareMode('pdf_single_hop')}
              >
                PDF Single-Hop
              </button>
              <button
                id="cmp-mode-cascade"
                type="button"
                className="seg-btn"
                data-active={compareMode === 'cascade_extension'}
                onClick={() => setCompareMode('cascade_extension')}
              >
                Cascade Ext.
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* KPI Delta Row */}
      <div className="kpi-row-4">
        <div className="kpi-card">
          <span className="kpi-card-label">Scenario A Exposure</span>
          <AnimatedCounter value={resA.systemExposure} className="kpi-card-value" />
          <span className="kpi-card-note">Top: {maxNodeA?.nodeId ?? '—'}</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-card-label">Scenario B Exposure</span>
          <AnimatedCounter value={resB.systemExposure} className="kpi-card-value" />
          <span className="kpi-card-note">Top: {maxNodeB?.nodeId ?? '—'}</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-card-label">Delta (B − A)</span>
          <AnimatedCounter
            value={deltaSystem}
            prefix={deltaSystem > 0 ? '+' : ''}
            className="kpi-card-value"
          />
          <span className="kpi-card-note">
            {deltaSystem < 0 ? 'Lower modelled exposure' : deltaSystem > 0 ? 'Higher modelled exposure' : 'No change'}
          </span>
        </div>
        <div className="kpi-card">
          <span className="kpi-card-label">Peak Exposure Shift</span>
          <AnimatedCounter
            value={(maxNodeB?.combinedExposure ?? 0) - (maxNodeA?.combinedExposure ?? 0)}
            prefix={(maxNodeB?.combinedExposure ?? 0) >= (maxNodeA?.combinedExposure ?? 0) ? '+' : ''}
            className="kpi-card-value"
          />
          <span className="kpi-card-note">
            {maxNodeA?.combinedExposure.toFixed(2)} → {maxNodeB?.combinedExposure.toFixed(2)}
          </span>
        </div>
      </div>

      {/* Diverging Node Diff Chart */}
      <section className="surface-card">
        <div className="card-head">
          <div>
            <h2 className="card-title">Node-by-Node Exposure Delta (B − A)</h2>
            <p className="card-subtitle">
              Negative values (cyan/emerald) indicate reduced exposure in Scenario B; positive
              values (orange) indicate increased exposure.
            </p>
          </div>
          <span className="provenance-chip">All 16 Nodes</span>
        </div>
        <div className="chart-box-tall">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={nodeDiffData} margin={{ left: -10, right: 12, bottom: 16 }}>
              <CartesianGrid stroke="rgba(148,163,184,0.12)" strokeDasharray="3 3" />
              <XAxis dataKey="node" stroke="#94a3b8" fontSize={10} angle={-32} textAnchor="end" height={48} />
              <YAxis stroke="#94a3b8" fontSize={11} />
              <ReferenceLine y={0} stroke="#64748b" />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#070c1d',
                  border: '1px solid rgba(34,211,238,0.35)',
                  borderRadius: 8,
                  fontSize: 12,
                }}
              />
              <Bar dataKey="delta" name="Exposure Δ (B − A)" radius={[3, 3, 3, 3]}>
                {nodeDiffData.map((row) => (
                  <Cell key={row.node} fill={row.delta <= 0 ? '#10b981' : '#f97316'} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* All 5 Presets Comparison Matrix */}
      <section className="surface-card">
        <div className="card-head">
          <div>
            <h2 className="card-title">Synthetic Scenario Matrix (All 5 Presets)</h2>
            <p className="card-subtitle">Computed live from Phase 1 exposure engine.</p>
          </div>
          <span className="provenance-chip">Synthetic</span>
        </div>
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Scenario</th>
                <th>Single-Hop S_k</th>
                <th>Cascade S_k</th>
                <th>Top Node</th>
                <th>Top R_j</th>
                <th>Max Rank Shift</th>
                <th>Nodes ≥ 0.45</th>
              </tr>
            </thead>
            <tbody>
              {allPresetMatrix.map((row) => (
                <tr key={row.id}>
                  <td style={{ fontWeight: 500, color: 'var(--text-primary)' }}>{row.fullName}</td>
                  <td className="mono">{row.singleSys.toFixed(3)}</td>
                  <td className="mono">{row.cascadeSys.toFixed(3)}</td>
                  <td className="mono" style={{ color: 'var(--accent-cyan)' }}>
                    {row.topNode}
                  </td>
                  <td className="mono">{row.topR.toFixed(3)}</td>
                  <td className="mono" style={{ color: row.maxShift > 0 ? '#fbbf24' : 'var(--text-dim)' }}>
                    {row.maxShift > 0 ? `+${row.maxShift}` : '0'}
                  </td>
                  <td className="mono">{row.elevatedCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Pareto Intervention Matrix */}
      <section className="surface-card">
        <div className="card-head">
          <div>
            <h2 className="card-title">Intervention Priority &amp; Pareto Matrix (PDF §3.F)</h2>
            <p className="card-subtitle">
              Evaluated against Scenario A ({presetA.shortName}). Compares hypothetical actions only
              — does not authorise real maintenance.
            </p>
          </div>
          <button
            id="btn-reset-efforts"
            type="button"
            className="ctrl-icon-btn"
            onClick={() => setEffortOverrides({})}
          >
            <RotateCcw size={12} />
            <span>Reset Efforts</span>
          </button>
        </div>

        <div className="formula-box" style={{ marginBottom: 'var(--space-4)', padding: '0.75rem' }}>
          <MathFormula
            display
            tex="\mathrm{Priority}(a) = \frac{E(S_{\text{before}}) - E(S_{\text{after action } a})}{\mathrm{Effort}(a)}"
          />
        </div>

        <div className="two-col-grid" style={{ marginBottom: 'var(--space-5)' }}>
          <div>
            <span className="field-label" style={{ marginBottom: '0.4rem' }}>
              Pareto Plane: Exposure Reduction ΔE(S) vs. Effort(a)
            </span>
            <div className="chart-box">
              <ResponsiveContainer width="100%" height="100%">
                <ScatterChart margin={{ left: -8, right: 16, top: 12, bottom: 8 }}>
                  <CartesianGrid stroke="rgba(148,163,184,0.12)" strokeDasharray="3 3" />
                  <XAxis
                    type="number"
                    dataKey="effort"
                    name="Effort"
                    stroke="#94a3b8"
                    fontSize={11}
                    domain={[0, 10]}
                  />
                  <YAxis
                    type="number"
                    dataKey="reduction"
                    name="ΔE(S)"
                    stroke="#94a3b8"
                    fontSize={11}
                  />
                  <ZAxis type="number" dataKey="priority" range={[60, 260]} name="Priority" />
                  <Tooltip
                    cursor={{ strokeDasharray: '3 3' }}
                    contentStyle={{
                      backgroundColor: '#070c1d',
                      border: '1px solid rgba(34,211,238,0.35)',
                      borderRadius: 8,
                      fontSize: 12,
                    }}
                  />
                  <Scatter name="Hypothetical Actions" data={paretoData} fill="#22d3ee" />
                </ScatterChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div>
            <span className="field-label" style={{ marginBottom: '0.4rem' }}>
              Ranked Priority Ratio (ΔE / Effort)
            </span>
            <div className="chart-box">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={interventionRankings.map((r) => ({
                    name: r.actionId.replace('ACT-', ''),
                    priority: Number(r.priorityScore.toFixed(4)),
                  }))}
                  layout="vertical"
                  margin={{ left: 20, right: 12 }}
                >
                  <CartesianGrid stroke="rgba(148,163,184,0.12)" strokeDasharray="3 3" />
                  <XAxis type="number" stroke="#94a3b8" fontSize={10} />
                  <YAxis type="category" dataKey="name" stroke="#cbd5e1" fontSize={10} width={118} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#070c1d',
                      border: '1px solid rgba(34,211,238,0.35)',
                      borderRadius: 8,
                      fontSize: 12,
                    }}
                  />
                  <Bar dataKey="priority" name="Priority Score" fill="#3b82f6" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Candidate Action (Hypothetical)</th>
                <th>ΔE(S)</th>
                <th>Effort(a)</th>
                <th>Priority</th>
                <th>3D Preview</th>
              </tr>
            </thead>
            <tbody>
              {interventionRankings.map((item, idx) => (
                <tr key={item.actionId}>
                  <td className="mono">{idx + 1}</td>
                  <td>{item.title}</td>
                  <td className="mono" style={{ color: '#34d399' }}>
                    -{item.exposureReduction.toFixed(4)}
                  </td>
                  <td>
                    <input
                      type="number"
                      min={0.5}
                      max={20}
                      step={0.5}
                      value={item.effort}
                      aria-label={`Effort cost for ${item.title}`}
                      onChange={(e) =>
                        setEffortOverrides((prev) => ({
                          ...prev,
                          [item.actionId]: Math.max(0.5, parseFloat(e.target.value) || 1),
                        }))
                      }
                    />
                  </td>
                  <td className="mono" style={{ color: 'var(--accent-cyan)', fontWeight: 600 }}>
                    {item.priorityScore.toFixed(4)}
                  </td>
                  <td>
                    <button
                      id={`apply-action-${item.actionId}`}
                      type="button"
                      className="btn-secondary btn-compact"
                      onClick={() => handleApplyToLab(item.actionId)}
                    >
                      <span>Apply in 3D</span>
                      <ArrowRight size={12} aria-hidden="true" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* PDF Page 5 Live Synthetic Validation Suite */}
      <section className="surface-card">
        <div className="card-head">
          <div>
            <h2 className="card-title">Live Synthetic Validation Benchmark (PDF p. 5)</h2>
            <p className="card-subtitle">
              Real-time top-k detection comparison across planted interacting-fault scenarios and
              ±20% edge-weight sensitivity sweep.
            </p>
          </div>
          <button
            id="btn-rerun-validation"
            type="button"
            className="ctrl-icon-btn"
            onClick={() => setValidationRunKey((k) => k + 1)}
          >
            <Play size={12} />
            <span>Re-run ({validationReport.totalRuntimeMs.toFixed(2)} ms)</span>
          </button>
        </div>

        <div className="two-col-grid">
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Planted Scenario</th>
                  <th>Baseline Top-3</th>
                  <th>NEXUS-X Top-3</th>
                  <th>Baseline Top-5</th>
                  <th>NEXUS-X Top-5</th>
                </tr>
              </thead>
              <tbody>
                {validationReport.scenarios.map((s) => (
                  <tr key={s.presetId}>
                    <td>{s.presetName}</td>
                    <td className="mono">
                      {s.baselineTop3Hits}/{s.targetCount}
                    </td>
                    <td className="mono" style={{ color: '#34d399', fontWeight: 600 }}>
                      {s.nexusTop3Hits}/{s.targetCount}
                    </td>
                    <td className="mono">
                      {s.baselineTop5Hits}/{s.targetCount}
                    </td>
                    <td className="mono" style={{ color: 'var(--accent-cyan)', fontWeight: 600 }}>
                      {s.nexusTop5Hits}/{s.targetCount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="chart-box" style={{ height: 220 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={validationReport.sensitivitySweep} margin={{ left: -12, right: 12 }}>
                <CartesianGrid stroke="rgba(148,163,184,0.12)" strokeDasharray="3 3" />
                <XAxis dataKey="label" stroke="#94a3b8" fontSize={10} />
                <YAxis stroke="#94a3b8" fontSize={10} domain={['auto', 'auto']} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#070c1d',
                    border: '1px solid rgba(34,211,238,0.35)',
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="systemExposure" name="System Exposure S_k" fill="#22d3ee" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>
    </main>
  )
}
