import { useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import {
  Activity,
  ArrowRight,
  GitBranch,
  Layers,
  Network,
  ShieldCheck,
  Sliders,
} from 'lucide-react'
import { MathFormula } from '../components/math/MathFormula'
import { CinematicHeroCanvas } from '../components/three/cinematic/CinematicHeroCanvas'
import { getPresetById } from '../data/presets'
import { SUBSYSTEM_META, SYNTH_METRO_16 } from '../data/synthMetro16'
import { computeGraphExposure } from '../lib/math'
import type { SubsystemId } from '../types/graph'

interface HomePageProps {
  onNavigate: (route: 'explorer' | 'simulate' | 'scenarios' | 'methodology' | 'about') => void
}

const REVEAL = {
  initial: { opacity: 0, y: 14 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, amount: 0.08 },
  transition: { duration: 0.42, ease: [0.22, 1, 0.36, 1] as const },
}

const LAYER_DETAILS: Record<SubsystemId, { role: string; keyRisk: string }> = {
  power: {
    role: 'Primary electrical supply, traction bus, and reserve battery/UPS backing critical comms and signalling.',
    keyRisk: 'Reduced backup availability alone appears moderate, yet erodes resilience across dependent layers simultaneously.',
  },
  communications: {
    role: 'Optical core trunk, radio/comms link beta, and redundant telemetry relays bridging stations and control desks.',
    keyRisk: 'Intermittent link degradation pairs silently with reserve power stress inside Noisy-OR exposure scoring.',
  },
  station: {
    role: 'Local SCADA monitoring, platform screen interfaces, ventilation auxiliaries, and emergency station lighting.',
    keyRisk: 'Acts as an intermediate conduit transferring feeder/comms disturbances toward trackside signalling.',
  },
  signalling: {
    role: 'Interlocking logic, track occupancy circuits, and wayside controllers coordinating movement authority.',
    keyRisk: 'Converging upstream dependencies push healthy-looking interlocking nodes up to top NEXUS-X rankings.',
  },
  operations: {
    role: 'Operational coordination desks, headway dispatch planning, and top-level train movement readiness (event T).',
    keyRisk: 'Most exposed terminal layer when moderate upstream faults accumulate across power and communications.',
  },
}

const LAYER_ORDER: SubsystemId[] = ['power', 'communications', 'station', 'signalling', 'operations']

export default function HomePage({ onNavigate }: HomePageProps) {
  const [selectedLayer, setSelectedLayer] = useState<SubsystemId>('power')

  // Live Phase 1 teaser comparing Component-Only Baseline vs. NEXUS-X on PDF hypothetical preset
  const teaserRows = useMemo(() => {
    const preset = getPresetById('hidden_interaction_pdf')
    const summary = computeGraphExposure(
      SYNTH_METRO_16,
      preset.conditions,
      'pdf_single_hop',
      'weighted_mean',
    )
    return summary.orderedByNexus.slice(0, 4)
  }, [])

  const activeLayerMeta = SUBSYSTEM_META[selectedLayer]
  const activeLayerNodes = useMemo(
    () => SYNTH_METRO_16.nodes.filter((n) => n.subsystem === selectedLayer),
    [selectedLayer],
  )

  return (
    <div className="cinematic-page-root">
      {/* FULL-SCREEN 4-ACT CINEMATIC 3D HERO */}
      <CinematicHeroCanvas
        onExplore={() => onNavigate('explorer')}
        onMethodology={() => onNavigate('methodology')}
      />

      {/* INTERACTIVE EDITORIAL HOMEPAGE BELOW THE HERO */}
      <main className="home-page">
        {/* About NEXUS-X */}
        <motion.section className="home-section" {...REVEAL}>
          <div className="home-section-head">
            <span className="section-label">About NEXUS-X</span>
            <h2 className="home-section-title">
              From Physical Metro Corridors to Explainable Mathematical Intelligence
            </h2>
            <p className="page-lead" style={{ fontSize: 'var(--text-base)' }}>
              NEXUS-X is a student research prototype exploring how connected metro subsystems —
              power, communications, station equipment, signalling, and train operations — interact
              under moderate simultaneous degradations. All networks and probabilities are{' '}
              <strong>synthetic assumptions</strong> for offline analysis and demonstration.
            </p>
          </div>
          <div className="four-col-grid">
            <div className="kpi-card">
              <span className="kpi-card-label">Synthetic Graph</span>
              <span className="kpi-card-value mono">16 Nodes</span>
              <span className="kpi-card-note">SYNTH-METRO-16 DAG</span>
            </div>
            <div className="kpi-card">
              <span className="kpi-card-label">Dependency Links</span>
              <span className="kpi-card-value mono">27 Edges</span>
              <span className="kpi-card-note">Directed, weighted w_ij</span>
            </div>
            <div className="kpi-card">
              <span className="kpi-card-label">Architecture</span>
              <span className="kpi-card-value mono">5 Layers</span>
              <span className="kpi-card-note">Power → Train Operations</span>
            </div>
            <div className="kpi-card">
              <span className="kpi-card-label">Data Integrity</span>
              <span className="kpi-card-value mono" style={{ color: '#22d3ee' }}>100%</span>
              <span className="kpi-card-note">Labelled synthetic only</span>
            </div>
          </div>
        </motion.section>

        {/* The Problem We Address */}
        <motion.section className="home-section" {...REVEAL}>
          <div className="home-section-head">
            <span className="section-label">The Problem We Address</span>
            <h2 className="home-section-title">
              Why Interconnected Dependencies Matter Beyond Single Alerts
            </h2>
          </div>
          <div className="two-col-grid">
            <article className="surface-card">
              <span className="section-label">Component-Only View</span>
              <h3 style={{ fontSize: '1.12rem', marginBottom: '0.5rem' }}>
                Siloed Thresholds Hide Combined Exposure
              </h3>
              <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-muted)', lineHeight: 1.65 }}>
                Checking each subsystem independently works for obvious severe faults, yet misses
                situations where backup power (<span className="mono">PWR-03 = 0.42</span>) and a
                comms link (<span className="mono">COM-02 = 0.45</span>) both degrade moderately —
                leaving healthy-looking downstream nodes unprioritised.
              </p>
            </article>
            <article className="surface-card">
              <span className="section-label">Dependency-Aware Intelligence</span>
              <h3 style={{ fontSize: '1.12rem', marginBottom: '0.5rem' }}>
                Tracing Exact Upstream Propagation Paths
              </h3>
              <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-muted)', lineHeight: 1.65 }}>
                NEXUS-X evaluates directed interactions with Noisy-OR exposure scoring, Bayesian
                updating, and seeded Monte Carlo simulation — explaining every elevated score via
                transparent leave-one-out contributions <span className="mono">C_i→j</span>.
              </p>
            </article>
          </div>
        </motion.section>

        {/* How NEXUS-X Works (5-Step PDF Workflow) */}
        <motion.section className="home-section" {...REVEAL}>
          <div className="home-section-head">
            <span className="section-label">How NEXUS-X Works</span>
            <h2 className="home-section-title">Five-Step Transparent Analysis Workflow</h2>
          </div>
          <div className="workflow-strip">
            {[
              { n: '01', t: 'Define Components', d: 'Organise 16 synthetic components across 5 functional metro layers.' },
              { n: '02', t: 'Map Dependencies', d: 'Connect subsystems via directed edges weighted w_ij ∈ [0, 1].' },
              { n: '03', t: 'Enter Conditions', d: 'Assign Normal, Degraded, or Failed states and scores x_i ∈ [0, 1].' },
              { n: '04', t: 'Run Math Model', d: 'Execute Noisy-OR, Bayes posterior updates, and Monte Carlo trials.' },
              { n: '05', t: 'View Risk + Actions', d: 'Inspect causal paths and rank hypothetical checks by ΔE / Effort.' },
            ].map((s) => (
              <div key={s.n} className="workflow-strip-card">
                <span className="workflow-strip-num">{s.n}</span>
                <div className="workflow-strip-title">{s.t}</div>
                <p className="workflow-strip-desc">{s.d}</p>
              </div>
            ))}
          </div>
        </motion.section>

        {/* Five Metro Subsystem Layers (Interactive Selector) */}
        <motion.section className="home-section" {...REVEAL}>
          <div className="home-section-head">
            <span className="section-label">Five Metro Subsystem Layers</span>
            <h2 className="home-section-title">Explore Each Layer of the Digital Twin</h2>
          </div>
          <div className="layer-spotlight">
            <div className="layer-spotlight-tabs" role="tablist" aria-label="Metro subsystem layers">
              {LAYER_ORDER.map((id) => {
                const meta = SUBSYSTEM_META[id]
                const count = SYNTH_METRO_16.nodes.filter((n) => n.subsystem === id).length
                return (
                  <button
                    key={id}
                    id={`home-layer-tab-${id}`}
                    type="button"
                    role="tab"
                    aria-selected={selectedLayer === id}
                    className="layer-spotlight-btn"
                    data-active={selectedLayer === id}
                    onClick={() => setSelectedLayer(id)}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.55rem' }}>
                      <span
                        className="layer-chip-dot"
                        style={{ backgroundColor: meta.color }}
                      />
                      <span style={{ fontWeight: 500 }}>
                        L{meta.layer} {meta.label}
                      </span>
                    </span>
                    <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--text-dim)' }}>
                      {count} nodes
                    </span>
                  </button>
                )
              })}
            </div>

            <article className="surface-card">
              <div className="card-head" style={{ marginBottom: '0.75rem' }}>
                <div>
                  <span className="section-label" style={{ color: activeLayerMeta.color }}>
                    Layer {activeLayerMeta.layer} • Digital Twin Subsystem
                  </span>
                  <h3 className="card-title">{activeLayerMeta.label}</h3>
                </div>
                <button
                  type="button"
                  className="btn-secondary btn-compact"
                  onClick={() => onNavigate('explorer')}
                >
                  Open in 3D Lab
                </button>
              </div>
              <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', marginBottom: '0.6rem' }}>
                {LAYER_DETAILS[selectedLayer].role}
              </p>
              <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                <strong>Interaction insight:</strong> {LAYER_DETAILS[selectedLayer].keyRisk}
              </p>
              <div className="layer-spotlight-nodes">
                {activeLayerNodes.map((n) => (
                  <div key={n.id} className="layer-node-mini">
                    <div className="mono" style={{ fontSize: '0.72rem', color: activeLayerMeta.color }}>
                      {n.id}
                    </div>
                    <div style={{ fontSize: '0.86rem', fontWeight: 600, margin: '0.2rem 0' }}>
                      {n.label}
                    </div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                      Criticality c = {n.criticalityWeight.toFixed(1)} (synthetic)
                    </div>
                  </div>
                ))}
              </div>
            </article>
          </div>
        </motion.section>

        {/* Live Interactive Network Preview Table */}
        <motion.section className="home-section" {...REVEAL}>
          <div className="surface-card teaser-panel">
            <div>
              <span className="section-label">Interactive Network Preview • PDF Hypothetical</span>
              <h2 className="home-section-title">
                Live Computed Rank Shifts on SYNTH-METRO-16
              </h2>
              <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-muted)', marginBottom: '1.25rem' }}>
                Calculated directly from the Phase 1 engine using Exact PDF Single-Hop Noisy-OR
                with synthetic moderate faults at <span className="mono">PWR-03 (0.42)</span> and{' '}
                <span className="mono">COM-02 (0.45)</span>.
              </p>
              <div className="hero-actions">
                <button
                  type="button"
                  className="btn-primary btn-compact"
                  onClick={() => onNavigate('explorer')}
                >
                  <span>Inspect in 3D Lab</span>
                  <ArrowRight size={14} />
                </button>
                <button
                  type="button"
                  className="btn-secondary btn-compact"
                  onClick={() => onNavigate('scenarios')}
                >
                  Compare Scenarios
                </button>
              </div>
            </div>

            <div className="teaser-table" role="table" aria-label="Live Baseline vs NEXUS-X comparison">
              <div className="teaser-row head" role="row">
                <span>Node</span>
                <span>Rank Change</span>
                <span>Local x_i</span>
                <span>NEXUS R_j</span>
                <span>Shift</span>
              </div>
              {teaserRows.map((row) => (
                <div key={row.nodeId} className="teaser-row mono" role="row">
                  <span style={{ color: 'var(--accent-cyan)', fontWeight: 600 }}>{row.nodeId}</span>
                  <span style={{ fontFamily: 'var(--font-sans)', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                    #{row.baselineRank} → #{row.nexusRank}
                  </span>
                  <span>{row.localScore.toFixed(2)}</span>
                  <span style={{ color: row.combinedExposure >= 0.55 ? '#f97316' : '#f59e0b', fontWeight: 600 }}>
                    {row.combinedExposure.toFixed(3)}
                  </span>
                  <span style={{ color: row.rankShift > 0 ? '#fbbf24' : 'var(--text-dim)' }}>
                    {row.rankShift > 0 ? `+${row.rankShift}` : row.rankShift}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </motion.section>

        {/* Mathematical Intelligence & Project Capabilities */}
        <motion.section className="home-section" {...REVEAL}>
          <div className="home-section-head">
            <span className="section-label">Mathematical Intelligence &amp; Capabilities</span>
            <h2 className="home-section-title">Four Established Methods, One Research Platform</h2>
          </div>
          <div className="four-col-grid">
            <article className="surface-card">
              <Network size={20} color="#22d3ee" style={{ marginBottom: '0.7rem' }} />
              <h3 style={{ fontSize: '1rem', marginBottom: '0.4rem' }}>Noisy-OR Scoring</h3>
              <div style={{ marginBlock: '0.5rem' }}>
                <MathFormula tex="E_j = 1 - \prod (1 - w_{ij} x_i)" />
              </div>
              <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                Exact PDF single-hop default plus optional multi-hop cascade extension.
              </p>
            </article>
            <article className="surface-card">
              <Sliders size={20} color="#3b82f6" style={{ marginBottom: '0.7rem' }} />
              <h3 style={{ fontSize: '1rem', marginBottom: '0.4rem' }}>Bayesian Inference</h3>
              <div style={{ marginBlock: '0.5rem' }}>
                <MathFormula tex="P(T \mid e) = \frac{P(e \mid T)P(T)}{P(e)}" />
              </div>
              <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                Editable synthetic CPT tables and live prior sensitivity analysis.
              </p>
            </article>
            <article className="surface-card">
              <Activity size={20} color="#f59e0b" style={{ marginBottom: '0.7rem' }} />
              <h3 style={{ fontSize: '1rem', marginBottom: '0.4rem' }}>Monte Carlo Worker</h3>
              <div style={{ marginBlock: '0.5rem' }}>
                <MathFormula tex="\bar{S} = \frac{1}{N} \sum_{k=1}^N S_k" />
              </div>
              <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                Seeded off-thread runs up to 10,000 trials with exceedance probability.
              </p>
            </article>
            <article className="surface-card">
              <GitBranch size={20} color="#10b981" style={{ marginBottom: '0.7rem' }} />
              <h3 style={{ fontSize: '1rem', marginBottom: '0.4rem' }}>Pareto Interventions</h3>
              <div style={{ marginBlock: '0.5rem' }}>
                <MathFormula tex="\frac{E(S_0) - E(S_a)}{\mathrm{Effort}(a)}" />
              </div>
              <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                Ranks hypothetical verification checks and previews them live in 3D.
              </p>
            </article>
          </div>
          <div className="hero-actions" style={{ marginTop: 0 }}>
            <button type="button" className="btn-secondary btn-compact" onClick={() => onNavigate('simulate')}>
              Open Simulation Studio
            </button>
            <button type="button" className="btn-secondary btn-compact" onClick={() => onNavigate('methodology')}>
              View All 9 Equations
            </button>
          </div>
        </motion.section>

        {/* Impact & Future Scope */}
        <motion.section className="home-section" {...REVEAL}>
          <div className="two-col-grid">
            <article className="surface-card">
              <span className="section-label">Expected Impact</span>
              <h3 style={{ fontSize: '1.15rem', marginBottom: '0.6rem' }}>
                Transparent Decision Support
              </h3>
              <p style={{ fontSize: '0.88rem', color: 'var(--text-muted)', lineHeight: 1.65 }}>
                Makes cross-subsystem dependencies visible, reveals how moderate interacting
                conditions elevate downstream risk, and documents every assumption transparently.
                Does not replace qualified railway engineers or claim live UPMRC access.
              </p>
            </article>
            <article className="surface-card">
              <span className="section-label">Future Scope</span>
              <h3 style={{ fontSize: '1.15rem', marginBottom: '0.6rem' }}>
                Toward Calibrated Research Studies
              </h3>
              <p style={{ fontSize: '0.88rem', color: 'var(--text-muted)', lineHeight: 1.65 }}>
                Authorised parameter calibration, time-dependent Markov repair/restore models,
                common-cause failure analysis, uncertainty intervals, and historical validation
                with operator or academic partners.
              </p>
            </article>
          </div>
        </motion.section>

        {/* Team & Institute Banner */}
        <motion.section className="cta-banner" {...REVEAL}>
          <div>
            <span className="section-label" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
              <ShieldCheck size={14} /> Team BUGBUFFET • Dr. Virendra Swarup Institute of Computer Studies
            </span>
            <h2 className="home-section-title" style={{ marginBottom: '0.35rem' }}>
              Enter the Digital Metro Intelligence Lab
            </h2>
            <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)' }}>
              Built by <strong>Nikhil Rajpoot</strong> &amp; <strong>Laiba Fatima</strong> •
              Applied Mathematics &amp; Mathematical Modelling • 22 December 2026.
            </p>
          </div>
          <div className="hero-actions" style={{ marginTop: 0 }}>
            <button type="button" className="btn-primary" onClick={() => onNavigate('explorer')}>
              <span>Launch 3D Network Lab</span>
              <Layers size={15} />
            </button>
            <button type="button" className="btn-secondary" onClick={() => onNavigate('about')}>
              Project Dossier
            </button>
          </div>
        </motion.section>
      </main>
    </div>
  )
}
