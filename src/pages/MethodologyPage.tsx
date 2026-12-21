import { useState } from 'react'
import { MathFormula } from '../components/math/MathFormula'
import { computeNoisyOr } from '../lib/math'

interface FormulaBlock {
  id: string
  code: string
  title: string
  badge?: string
  tex: string
  meaning: string
  variables: string[]
  usage: string
  example: string
}

const FORMULAS: FormulaBlock[] = [
  {
    id: 'graph',
    code: '§3.A',
    title: 'Directed Weighted Dependency Graph',
    tex: 'G = (V, E), \\qquad i \\to j \\in E, \\qquad w_{ij} \\in [0, 1]',
    meaning:
      'Models a metro network as interconnected components where directed edges show which downstream functions rely on which upstream components.',
    variables: [
      'V: set of 16 synthetic metro components/subsystems.',
      'E: set of 27 directed dependency edges.',
      'i → j: function j depends on component i.',
      'w_ij: assumed strength of dependency (0 = independent, 1 = maximal coupling).',
    ],
    usage:
      'Forms the structural backbone of SYNTH-METRO-16 across 5 translucent layers. Enforced as a Directed Acyclic Graph (DAG) for exact topological evaluation.',
    example:
      'Edge E-COM02-OPS01 connects COM-02 (Radio/Comms Link Beta) → OPS-01 (OCC Coordination Desk) with synthetic weight w = 0.78.',
  },
  {
    id: 'condition',
    code: '§3.B',
    title: 'Component Condition & Prior Probability',
    tex: 'x_i \\in [0, 1], \\qquad p_i = P(\\text{degraded or failed}_i)',
    meaning:
      'Represents each component’s local condition score in a given scenario, from healthy (0) to severely degraded (1).',
    variables: [
      'x_i: continuous local degradation score.',
      'p_i: synthetic probability mass of degraded/failed states.',
      'Provenance tag: marks whether input is a synthetic default or user assumption.',
    ],
    usage:
      'Powers the inner solid core color inside the 3D Network Lab and defines the component-only baseline ranking (B_j = x_j).',
    example:
      'In the PDF Hypothetical preset, PWR-03 has moderate local condition x = 0.42 and COM-02 has x = 0.45, while OPS-01 stays low at x = 0.08.',
  },
  {
    id: 'noisy-or',
    code: '§3.C',
    title: 'Noisy-OR Incoming Exposure Score (Exact PDF Single-Hop)',
    badge: 'Default PDF Mode',
    tex: 'E_j = 1 - \\prod_{i \\in \\mathrm{Parents}(j)} (1 - w_{ij} x_i)',
    meaning:
      'Aggregates multiple upstream degradations non-linearly: even when each parent is moderate, their joint survival product shrinks quickly, raising incoming exposure E_j.',
    variables: [
      'E_j: incoming dependency exposure at node j (0 if node has no parents).',
      'Parents(j): set of direct upstream components i pointing into j.',
      'w_ij · x_i: individual weighted contribution term in [0, 1].',
    ],
    usage:
      'Serves as the default calculation in both /explorer and /simulate to remain strictly faithful to PDF page 4. It is a screening score, not a universal physical law.',
    example:
      'For OPS-01 receiving PWR-03 (0.70×0.42), COM-02 (0.78×0.45), and STN-04 (0.34×0.16): E ≈ 1 − (0.706)(0.649)(0.946) = 0.567.',
  },
  {
    id: 'combined',
    code: '§3.C',
    title: 'Combined Condition & Exposure Score',
    badge: 'Default PDF Mode',
    tex: 'R_j = 1 - (1 - x_j)(1 - E_j)',
    meaning:
      'Blends a node’s own local degradation x_j with its incoming upstream exposure E_j so either source (or both together) elevates the final screening score.',
    variables: [
      'R_j: combined interaction-aware exposure score in [0, 1].',
      'x_j: local condition score at node j.',
      'E_j: incoming dependency exposure from Parents(j).',
    ],
    usage:
      'Drives the outer translucent risk halo in 3D, NEXUS-X ranking order, and rank-shift comparisons against component-only Baseline rank.',
    example:
      'OPS-01 combines local x = 0.08 with incoming E = 0.567 → R = 1 − (0.92)(0.433) = 0.601, jumping from Baseline #10 to NEXUS-X #1.',
  },
  {
    id: 'cascade',
    code: 'Extension',
    title: 'Multi-Hop Cascade Extension',
    badge: 'Optional Prototype Extension',
    tex: 'E_j^{\\text{cascade}} = 1 - \\prod_{i \\in \\mathrm{Parents}(j)} (1 - w_{ij} R_i^{\\text{cascade}})',
    meaning:
      'Recursively passes each upstream node’s combined exposure R_i downstream in topological DAG order rather than stopping at direct parent local scores x_i.',
    variables: [
      'E_j^cascade: multi-hop incoming exposure accumulated across layers.',
      'R_i^cascade: previously computed total exposure of upstream parent i.',
    ],
    usage:
      'Provided as an explicit opt-in toggle in /explorer, /simulate, and /scenarios so judges can compare exact single-hop PDF logic against multi-hop cascade accumulation.',
    example:
      'Under Hidden Interaction, top-level OPS-03 rises from R = 0.254 (Exact PDF Single-Hop) to R = 0.931 (Cascade Extension).',
  },
  {
    id: 'leave-one-out',
    code: 'Explain',
    title: 'Leave-One-Out Dependency Contribution',
    tex: 'C_{i \\to j} = E_j - \\left(1 - \\prod_{u \\in \\mathrm{Parents}(j) \\setminus \\{i\\}} (1 - w_{uj} x_u^{\\text{eff}})\\right)',
    meaning:
      'Measures exactly how much incoming exposure E_j would drop if a single upstream parent i were removed from consideration.',
    variables: [
      'C_{i→j}: marginal contribution ΔE attributable to parent i.',
      'Parents(j) \\ {i}: all remaining upstream parents excluding i.',
      'x_u^eff: local x_u in Single-Hop mode, or R_u in Cascade mode.',
    ],
    usage:
      'Computed without division (safe when a term equals 1.0) to generate plain-English causal explanations and attribution bars in the Inspector drawer.',
    example:
      'Removing COM-02 from OPS-01 drops E_OPS01 by ΔE = +0.234 (largest single upstream driver under the PDF hypothetical pair).',
  },
  {
    id: 'bayes',
    code: '§3.D',
    title: 'Bayesian Posterior Reasoning',
    tex: 'P(T \\mid e) = \\frac{P(e \\mid T) \\times P(T)}{P(e)}, \\quad P(e) = P(e \\mid T)P(T) + P(e \\mid \\neg T)P(\\neg T)',
    meaning:
      'Updates the probability of a top-level operational vulnerability event T when discrete evidence states (Normal, Degraded, Failed) are observed.',
    variables: [
      'P(T): synthetic prior probability of elevated operational vulnerability.',
      'P(e | T), P(e | ¬T): factorized conditional likelihoods from declared CPTs.',
      'P(T | e): updated posterior probability given observed evidence e.',
    ],
    usage:
      'Powers the interactive Bayesian studio and editable CPT tables in /simulate, with live sensitivity sweeps across prior values.',
    example:
      'With synthetic prior P(T) = 0.14 and degraded PWR-03 & COM-02: P(T | e) = (0.2112 × 0.14) / 0.060528 = 0.4885.',
  },
  {
    id: 'monte-carlo',
    code: '§3.E',
    title: 'Monte Carlo Mean Exposure & Exceedance Probability',
    tex: '\\bar{S} = \\frac{1}{N} \\sum_{k=1}^{N} S_k, \\qquad \\hat{P}(S \\ge \\tau) = \\frac{\\mathrm{count}(S_k \\ge \\tau)}{N}',
    meaning:
      'Samples N synthetic scenarios from declared component probability distributions to estimate expected system exposure and tail risk above a chosen threshold τ.',
    variables: [
      'N: number of seeded random simulation trials (500–10,000).',
      'S_k: scalar system exposure in trial k (Weighted Mean, Peak, or OPS-03).',
      'τ: user-selected scenario threshold in [0, 1].',
    ],
    usage:
      'Runs off the main thread in a Web Worker using deterministic Mulberry32 PRNG, rendering histograms, percentiles, and convergence curves.',
    example:
      'At N = 2,000 trials (seed 20261222, τ = 0.35, Single-Hop) on the Hidden Interaction preset, mean exposure and exceedance are computed live in /simulate.',
  },
  {
    id: 'intervention',
    code: '§3.F',
    title: 'Intervention Prioritisation Score',
    tex: '\\mathrm{Priority}(a) = \\frac{E(S_{\\text{before}}) - E(S_{\\text{after action } a})}{\\mathrm{Effort}(a)}',
    meaning:
      'Ranks candidate hypothetical inspection or verification checks according to modelled exposure reduction achieved per unit of assumed effort cost.',
    variables: [
      'E(S_before): modelled system exposure before applying action a.',
      'E(S_after action a): recomputed exposure after modifying synthetic node/edge parameters.',
      'Effort(a): normalised synthetic effort cost (> 0).',
    ],
    usage:
      'Drives the Pareto scatter chart, priority bar chart, and "Apply in 3D" workflow on /scenarios. Never authorises real maintenance.',
    example:
      'Verifying Backup Power Transfer (Effort = 2.0) reduces Single-Hop S_k by 0.0598 → Priority = 0.0299 per effort unit.',
  },
]

export default function MethodologyPage() {
  // Interactive Noisy-OR Sandbox
  const [x1, setX1] = useState(0.42)
  const [w1, setW1] = useState(0.70)
  const [x2, setX2] = useState(0.45)
  const [w2, setW2] = useState(0.78)
  const [xLocal, setXLocal] = useState(0.08)

  const eVal = computeNoisyOr([w1 * x1, w2 * x2])
  const rVal = computeNoisyOr([xLocal, eVal])
  const linearMax = Math.max(xLocal, w1 * x1, w2 * x2)

  return (
    <main className="subpage">
      <header className="page-header" style={{ marginBottom: 0 }}>
        <span className="section-label">/methodology • Mathematical Foundations</span>
        <h1 className="page-title">Mathematical Model &amp; Equations</h1>
        <p className="page-lead">
          Complete breakdown of every equation powering NEXUS-X, grounded in Section 3 of the
          submission PDF with transparent labelling of the optional Multi-Hop Cascade Extension.
        </p>
      </header>

      {/* Interactive Noisy-OR Playground */}
      <section className="surface-card">
        <div className="card-head">
          <div>
            <h2 className="card-title">Interactive Noisy-OR Compounding Sandbox</h2>
            <p className="card-subtitle">
              Drag two moderate upstream inputs to see why combined exposure R_j outpaces any single
              component score.
            </p>
          </div>
          <span className="provenance-chip">Live Formula</span>
        </div>

        <div className="two-col-grid" style={{ alignItems: 'center' }}>
          <div className="panel-stack" style={{ gap: '0.65rem' }}>
            {[
              { label: 'Parent 1 condition x₁ (e.g. PWR-03)', val: x1, set: setX1 },
              { label: 'Parent 1 weight w₁', val: w1, set: setW1 },
              { label: 'Parent 2 condition x₂ (e.g. COM-02)', val: x2, set: setX2 },
              { label: 'Parent 2 weight w₂', val: w2, set: setW2 },
              { label: 'Local condition x_j (e.g. OPS-01)', val: xLocal, set: setXLocal },
            ].map((s) => (
              <div key={s.label} className="slider-row">
                <div className="slider-row-head">
                  <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>{s.label}</span>
                  <span className="mono slider-val">{s.val.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={s.val}
                  className="nx-range"
                  aria-label={s.label}
                  onChange={(e) => s.set(parseFloat(e.target.value))}
                />
              </div>
            ))}
          </div>

          <div className="panel-stack" style={{ gap: 'var(--space-4)' }}>
            <div className="formula-box" style={{ padding: '0.9rem' }}>
              <MathFormula
                display
                tex={`E_j = 1 - (1 - ${w1.toFixed(2)} \\cdot ${x1.toFixed(2)})(1 - ${w2.toFixed(2)} \\cdot ${x2.toFixed(2)}) = ${eVal.toFixed(3)}`}
              />
              <div style={{ marginTop: '0.6rem' }}>
                <MathFormula
                  display
                  tex={`R_j = 1 - (1 - ${xLocal.toFixed(2)})(1 - ${eVal.toFixed(3)}) = ${rVal.toFixed(3)}`}
                />
              </div>
            </div>

            <div className="kpi-row-3">
              <div className="kpi-card">
                <span className="kpi-card-label">Local Only x_j</span>
                <span className="kpi-card-value mono">{xLocal.toFixed(3)}</span>
              </div>
              <div className="kpi-card">
                <span className="kpi-card-label">Max Single Term</span>
                <span className="kpi-card-value mono">{linearMax.toFixed(3)}</span>
              </div>
              <div className="kpi-card">
                <span className="kpi-card-label">Noisy-OR R_j</span>
                <span className="kpi-card-value mono" style={{ color: '#f97316' }}>
                  {rVal.toFixed(3)}
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* All 9 Formulas */}
      <div className="panel-stack">
        {FORMULAS.map((f) => (
          <article key={f.id} className="formula-card">
            <div className="card-head" style={{ marginBottom: 0 }}>
              <div>
                <span className="section-label" style={{ marginBottom: '0.15rem' }}>
                  {f.code}
                </span>
                <h2 className="card-title">{f.title}</h2>
              </div>
              {f.badge && <span className="provenance-chip">{f.badge}</span>}
            </div>

            <div className="formula-box">
              <MathFormula display tex={f.tex} />
            </div>

            <div className="formula-meta-grid">
              <div className="formula-meta-block">
                <h4>1. What It Means</h4>
                <p>{f.meaning}</p>
              </div>
              <div className="formula-meta-block">
                <h4>2. Variables</h4>
                <ul>
                  {f.variables.map((v) => (
                    <li key={v}>{v}</li>
                  ))}
                </ul>
              </div>
              <div className="formula-meta-block">
                <h4>3. How Used in NEXUS-X</h4>
                <p>{f.usage}</p>
              </div>
              <div className="formula-meta-block">
                <h4>4. Synthetic Example</h4>
                <p>{f.example}</p>
              </div>
            </div>
          </article>
        ))}
      </div>

      {/* References */}
      <section className="surface-card">
        <span className="section-label">PDF Page 5 References</span>
        <h2 className="card-title" style={{ marginBottom: 'var(--space-3)' }}>
          Method Foundations
        </h2>
        <ol style={{ margin: 0, paddingLeft: '1.25rem', color: 'var(--text-secondary)', fontSize: '0.88rem', lineHeight: 1.8 }}>
          <li>J. Pearl, <em>Probabilistic Reasoning in Intelligent Systems: Networks of Plausible Inference</em>, Morgan Kaufmann, 1988.</li>
          <li>International Electrotechnical Commission, <em>IEC 61025: Fault Tree Analysis (FTA)</em>, 2006.</li>
          <li>N. Metropolis and S. Ulam, “The Monte Carlo Method,” <em>Journal of the American Statistical Association</em>, vol. 44, no. 247, 1949, pp. 335–341.</li>
          <li>R. Diestel, <em>Graph Theory</em>, 5th ed., Springer, 2017.</li>
        </ol>
      </section>
    </main>
  )
}
