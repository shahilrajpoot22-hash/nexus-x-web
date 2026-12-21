import { CheckCircle2, ShieldAlert, XCircle } from 'lucide-react'

export default function AboutPage() {
  return (
    <main className="subpage">
      <header className="page-header" style={{ marginBottom: 0 }}>
        <span className="section-label">/about • Project Dossier &amp; Research Integrity</span>
        <h1 className="page-title">About NEXUS-X</h1>
        <p className="page-lead">
          Mathematical Intelligence for Uncovering Hidden Interdependencies and Cascading Risk in
          Metro Systems — prepared by <strong>Team BUGBUFFET</strong> for{' '}
          <strong>Hackathon on Wheels — Ramanujan Edition</strong> (Maths in Motion).
        </p>
      </header>

      {/* Integrity Banner */}
      <div className="notice-banner">
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.55rem' }}>
          <ShieldAlert size={18} style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
          <div>
            <strong>Integrity Note (Verbatim Principle from Submission PDF p. 5):</strong> This is a
            proposed student research prototype. It does <strong>not</strong> claim access to
            internal UPMRC data, live operational telemetry, a verified UPMRC fault pattern, or
            worldwide novelty. All example inputs, networks, weights, CPTs, and scenarios are
            synthetic unless replaced by verified, authorised data.
          </div>
        </div>
      </div>

      {/* Overview, Problem, Solution */}
      <section className="three-col-grid">
        <article className="surface-card">
          <span className="section-label">Overview</span>
          <h2 className="card-title" style={{ marginBottom: '0.45rem' }}>Central Research Question</h2>
          <p style={{ fontSize: '0.86rem', color: 'var(--text-muted)', lineHeight: 1.6 }}>
            “Can dependency-aware analysis reveal high-risk combinations of individually moderate
            component conditions that a component-by-component ranking may overlook?”
          </p>
        </article>
        <article className="surface-card">
          <span className="section-label">Problem Statement</span>
          <h2 className="card-title" style={{ marginBottom: '0.45rem' }}>Siloed Component Views</h2>
          <p style={{ fontSize: '0.86rem', color: 'var(--text-muted)', lineHeight: 1.6 }}>
            Dependency records may sit across separate teams; individual thresholds miss interacting
            moderate faults; opaque risk scores erode trust; and student teams lack confidential
            operator records.
          </p>
        </article>
        <article className="surface-card">
          <span className="section-label">Proposed Solution</span>
          <h2 className="card-title" style={{ marginBottom: '0.45rem' }}>Explainable Prototype</h2>
          <p style={{ fontSize: '0.86rem', color: 'var(--text-muted)', lineHeight: 1.6 }}>
            Combines directed weighted graphs, Noisy-OR exposure scoring, Bayesian inference, seeded
            Monte Carlo simulation, and intervention priority ratios inside an interactive 3D
            research lab.
          </p>
        </article>
      </section>

      {/* Technical Architecture */}
      <section className="surface-card">
        <div className="card-head">
          <div>
            <h2 className="card-title">Technical Architecture</h2>
            <p className="card-subtitle">
              Single source of truth pure TypeScript math engine with Web Worker compute and
              optional standalone Python parity verification.
            </p>
          </div>
          <span className="provenance-chip">No Backend Required</span>
        </div>
        <div className="arch-flow">
          <div className="arch-node">
            <div className="arch-node-title">1. Synthetic Data</div>
            <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
              SYNTH-METRO-16 DAG, 5 scenario presets, normalized Bayesian CPTs, and 7 hypothetical
              intervention actions.
            </p>
          </div>
          <div className="arch-node">
            <div className="arch-node-title">2. Pure Math Engine</div>
            <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
              Deterministic TS modules (`src/lib/math/`): Kahn DAG, Noisy-OR, leave-one-out, Bayes,
              seeded Monte Carlo, and Priority(a).
            </p>
          </div>
          <div className="arch-node">
            <div className="arch-node-title">3. Reactive Store &amp; Worker</div>
            <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
              Zustand links UI sliders directly to calculations while a dedicated Web Worker runs
              up to 10,000 Monte Carlo trials off-thread.
            </p>
          </div>
          <div className="arch-node">
            <div className="arch-node-title">4. 3D Lab &amp; Dashboards</div>
            <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
              React Three Fiber 3D scene + instanced particles + accessible 2D SVG fallback +
              Recharts + KaTeX.
            </p>
          </div>
        </div>
      </section>

      {/* Boundaries: What NEXUS-X Is / Is Not */}
      <section className="two-col-grid">
        <article className="surface-card">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.65rem' }}>
            <CheckCircle2 size={18} color="#34d399" />
            <h2 className="card-title">What NEXUS-X Is</h2>
          </div>
          <ul style={{ margin: 0, paddingLeft: '1.2rem', fontSize: '0.86rem', color: 'var(--text-secondary)', lineHeight: 1.75 }}>
            <li>Offline dependency-modelling and scenario-analysis layer.</li>
            <li>Explainable screening score showing upstream propagation paths.</li>
            <li>Reproducible synthetic student prototype with Vitest &amp; Python parity tests.</li>
            <li>Interactive educational demonstration of established mathematical methods.</li>
          </ul>
        </article>
        <article className="surface-card">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.65rem' }}>
            <XCircle size={18} color="#f87171" />
            <h2 className="card-title">What NEXUS-X Is Not</h2>
          </div>
          <ul style={{ margin: 0, paddingLeft: '1.2rem', fontSize: '0.86rem', color: 'var(--text-secondary)', lineHeight: 1.75 }}>
            <li>Not a crowd-counting tool or passenger-flow predictor.</li>
            <li>Not a live fault-diagnosis replacement or automatic metro-control system.</li>
            <li>Not a certified safety-assurance system or real accident predictor.</li>
            <li>Not claiming access to confidential UPMRC data or worldwide algorithmic novelty.</li>
          </ul>
        </article>
      </section>

      {/* Limitations & Future Scope */}
      <section className="two-col-grid">
        <article className="surface-card">
          <span className="section-label">Limitations &amp; Safeguards</span>
          <h2 className="card-title" style={{ marginBottom: '0.6rem' }}>Current Constraints</h2>
          <ul style={{ margin: 0, paddingLeft: '1.2rem', fontSize: '0.85rem', color: 'var(--text-muted)', lineHeight: 1.7 }}>
            <li>Synthetic probabilities and edge weights are not calibrated operational measurements.</li>
            <li>Incomplete graphs may omit real-world dependencies or common-cause events.</li>
            <li>Bayesian posteriors depend directly on conditional probability assumptions.</li>
            <li>Real deployment requires authorised data, domain-expert review, cybersecurity assessment, and formal safety assurance.</li>
          </ul>
        </article>
        <article className="surface-card">
          <span className="section-label">Future Scope</span>
          <h2 className="card-title" style={{ marginBottom: '0.6rem' }}>Research Roadmap</h2>
          <ul style={{ margin: 0, paddingLeft: '1.2rem', fontSize: '0.85rem', color: 'var(--text-muted)', lineHeight: 1.7 }}>
            <li>Calibrate parameters using authorised, anonymised maintenance and incident records.</li>
            <li>Add time-dependent component states and repair/restore transitions via Markov models.</li>
            <li>Model common-cause failures and formal uncertainty intervals.</li>
            <li>Validate historical scenarios with operator or academic partners.</li>
          </ul>
        </article>
      </section>

      {/* Technology Stack & Team */}
      <section className="two-col-grid">
        <article className="surface-card">
          <span className="section-label">Technology Stack</span>
          <h2 className="card-title" style={{ marginBottom: '0.6rem' }}>Implementation Stack</h2>
          <ul className="config-list">
            <li className="config-item"><span className="config-key">Frontend Framework</span><span className="config-val">React 19 + TypeScript (strict) + Vite 8</span></li>
            <li className="config-item"><span className="config-key">3D Visualization</span><span className="config-val">Three.js 0.187 + React Three Fiber 9</span></li>
            <li className="config-item"><span className="config-key">State &amp; Motion</span><span className="config-val">Zustand 5 + Framer Motion</span></li>
            <li className="config-item"><span className="config-key">Charts &amp; Math</span><span className="config-val">Recharts 3 + KaTeX</span></li>
            <li className="config-item"><span className="config-key">Verification</span><span className="config-val">Vitest + Standalone Python Parity Script</span></li>
          </ul>
        </article>

        <article className="surface-card">
          <span className="section-label">Team BUGBUFFET</span>
          <h2 className="card-title" style={{ marginBottom: '0.6rem' }}>Authors &amp; Institution</h2>
          <ul className="config-list">
            <li className="config-item"><span className="config-key">Team Member 1</span><span className="config-val">Nikhil Rajpoot</span></li>
            <li className="config-item"><span className="config-key">Team Member 2</span><span className="config-val">Laiba Fatima</span></li>
            <li className="config-item"><span className="config-key">Institution</span><span className="config-val">Dr. Virendra Swarup Institute of Computer Studies (Dr.VSICS)</span></li>
            <li className="config-item"><span className="config-key">Track</span><span className="config-val">Applied Mathematics &amp; Mathematical Modelling</span></li>
            <li className="config-item"><span className="config-key">Event Date</span><span className="config-val">22 December 2026</span></li>
          </ul>
        </article>
      </section>
    </main>
  )
}
