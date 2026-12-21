import { ArrowUpRight, Info } from 'lucide-react'
import { explainNodeExposure } from '../../lib/math'
import { useNexusStore } from '../../store/useNexusStore'
import { getRiskMeta } from '../../utils/riskColor'

export function InspectorDrawer() {
  const graph = useNexusStore((s) => s.graph)
  const conditions = useNexusStore((s) => s.conditions)
  const exposureMode = useNexusStore((s) => s.exposureMode)
  const exposureSummary = useNexusStore((s) => s.exposureSummary)
  const selectedNodeId = useNexusStore((s) => s.selectedNodeId)
  const selectedEdgeId = useNexusStore((s) => s.selectedEdgeId)

  const selectNode = useNexusStore((s) => s.selectNode)
  const setEdgeWeight = useNexusStore((s) => s.setEdgeWeight)
  const setNodeConditionScore = useNexusStore((s) => s.setNodeConditionScore)

  const selectedNode = selectedNodeId
    ? graph.nodes.find((n) => n.id === selectedNodeId) ?? null
    : null
  const selectedNodeRes = selectedNodeId ? exposureSummary.nodes[selectedNodeId] ?? null : null
  const selectedEdge = selectedEdgeId
    ? graph.edges.find((e) => e.id === selectedEdgeId) ?? null
    : null

  const sysMeta = getRiskMeta(exposureSummary.systemExposure)
  const maxShiftNode = exposureSummary.orderedByNexus.reduce(
    (best, cur) => (cur.rankShift > (best?.rankShift ?? 0) ? cur : best),
    null as (typeof exposureSummary.orderedByNexus)[number] | null,
  )
  const maxShift = maxShiftNode && maxShiftNode.rankShift > 0 ? maxShiftNode.rankShift : 0

  return (
    <aside className="explorer-drawer" aria-label="Risk inspector and explainability panel">
      <div className="drawer-head">
        <div>
          <span className="drawer-eyebrow">Live Math Output</span>
          <h2 className="drawer-title">Risk &amp; Inspector</h2>
        </div>
        <span className="provenance-chip">
          {exposureMode === 'pdf_single_hop' ? 'Single-Hop' : 'Cascade'}
        </span>
      </div>

      {/* System Exposure KPI Summary */}
      <section className="kpi-strip">
        <div className="kpi-box">
          <span className="kpi-label">System S_k</span>
          <span className="kpi-value mono" style={{ color: sysMeta.color }}>
            {exposureSummary.systemExposure.toFixed(3)}
          </span>
        </div>
        <div className="kpi-box">
          <span className="kpi-label">Top Node</span>
          <span className="kpi-value mono">
            {exposureSummary.orderedByNexus[0]?.nodeId ?? '—'}
          </span>
        </div>
        <div
          className="kpi-box"
          title={
            maxShiftNode && maxShift > 0
              ? `Largest rank elevation: ${maxShiftNode.nodeId} (Baseline #${maxShiftNode.baselineRank} → NEXUS-X #${maxShiftNode.nexusRank})`
              : 'No positive rank elevation'
          }
        >
          <span className="kpi-label">Max Shift</span>
          <span className="kpi-value mono" style={{ color: maxShift > 0 ? '#fbbf24' : 'var(--text-muted)' }}>
            {maxShift > 0 ? `+${maxShift}↑` : '0'}
          </span>
        </div>
      </section>

      {/* Selected Node Inspector */}
      {selectedNode && selectedNodeRes && (
        <section className="drawer-section inspector-card">
          <div className="inspector-head">
            <div>
              <span className="mono inspector-id">{selectedNode.id}</span>
              <h3 className="inspector-name">{selectedNode.label}</h3>
            </div>
            <span
              className="risk-pill mono"
              style={{
                color: getRiskMeta(selectedNodeRes.combinedExposure).color,
                backgroundColor: getRiskMeta(selectedNodeRes.combinedExposure).softBg,
              }}
            >
              {getRiskMeta(selectedNodeRes.combinedExposure).shortTag}
            </span>
          </div>

          <p className="field-hint">{selectedNode.description}</p>

          <div className="metric-grid">
            <div className="metric-cell">
              <span className="metric-k">Local x_i</span>
              <span className="metric-v mono">{selectedNodeRes.localScore.toFixed(3)}</span>
            </div>
            <div className="metric-cell">
              <span className="metric-k">Incoming E_j</span>
              <span className="metric-v mono">{selectedNodeRes.incomingExposure.toFixed(3)}</span>
            </div>
            <div className="metric-cell">
              <span className="metric-k">Combined R_j</span>
              <span
                className="metric-v mono"
                style={{ color: getRiskMeta(selectedNodeRes.combinedExposure).color }}
              >
                {selectedNodeRes.combinedExposure.toFixed(3)}
              </span>
            </div>
          </div>

          <div className="rank-compare-row mono">
            <span>Baseline #{selectedNodeRes.baselineRank}</span>
            <ArrowUpRight size={13} aria-hidden="true" />
            <span>NEXUS-X #{selectedNodeRes.nexusRank}</span>
            <span
              className="rank-shift-badge"
              data-positive={selectedNodeRes.rankShift > 0}
            >
              {selectedNodeRes.rankShift > 0
                ? `+${selectedNodeRes.rankShift}`
                : selectedNodeRes.rankShift}
            </span>
          </div>

          {/* Direct Local Condition Editor */}
          <div className="inline-slider">
            <div className="slider-row-head">
              <label htmlFor="inspector-node-score" className="field-label" style={{ margin: 0 }}>
                Adjust local x_i
              </label>
              <span className="provenance-chip">
                {conditions[selectedNode.id]?.provenance === 'user_assumption'
                  ? 'User Assumption'
                  : 'Synthetic Default'}
              </span>
            </div>
            <input
              id="inspector-node-score"
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={selectedNodeRes.localScore}
              className="nx-range"
              onChange={(e) => setNodeConditionScore(selectedNode.id, parseFloat(e.target.value))}
            />
          </div>

          {/* Explainability Narrative */}
          {(() => {
            const exp = explainNodeExposure(graph, selectedNodeRes, exposureMode)
            return (
              <div className="explain-box">
                <div className="explain-title">
                  <Info size={13} aria-hidden="true" />
                  <span>{exp.headline}</span>
                </div>
                <p className="explain-text">{exp.summary}</p>
                <p className="explain-meta">{exp.modeNote}</p>
              </div>
            )
          })()}

          {/* Leave-one-out Marginal Contributions */}
          {selectedNodeRes.contributions.length > 0 && (
            <div className="contrib-block">
              <span className="field-label">Upstream Contributions (C_i→j)</span>
              <div className="contrib-list">
                {selectedNodeRes.contributions.map((c) => {
                  const pct = Math.min(100, c.marginalContribution * 180)
                  return (
                    <div key={c.edgeId} className="contrib-item">
                      <div className="contrib-head">
                        <button
                          type="button"
                          className="slider-node-link"
                          onClick={() => selectNode(c.sourceId)}
                        >
                          <span className="mono">{c.sourceId}</span>
                          <span className="slider-node-name">{c.sourceLabel}</span>
                        </button>
                        <span className="mono contrib-val">
                          +{c.marginalContribution.toFixed(3)}
                        </span>
                      </div>
                      <div className="contrib-track">
                        <div className="contrib-fill" style={{ width: `${pct}%` }} />
                      </div>
                      <div className="contrib-sub mono">
                        w={c.weight.toFixed(2)} • eff={c.effectiveUpstream.toFixed(2)}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Selected Edge Inspector */}
      {selectedEdge && (() => {
        const srcRes = exposureSummary.nodes[selectedEdge.source]
        const dstNode = graph.nodes.find((n) => n.id === selectedEdge.target)
        const srcNode = graph.nodes.find((n) => n.id === selectedEdge.source)
        const effUp =
          exposureMode === 'cascade_extension'
            ? (srcRes?.combinedExposure ?? 0)
            : (srcRes?.localScore ?? 0)
        const term = selectedEdge.weight * effUp
        return (
          <section className="drawer-section inspector-card">
            <div className="inspector-head">
              <div>
                <span className="mono inspector-id">{selectedEdge.id}</span>
                <h3 className="inspector-name">
                  {selectedEdge.source} → {selectedEdge.target}
                </h3>
              </div>
              <span className="provenance-chip">
                {selectedEdge.provenance === 'user_assumption' ? 'Edited' : 'Synthetic'}
              </span>
            </div>
            <p className="field-hint">{selectedEdge.rationale}</p>

            <div className="metric-grid">
              <div className="metric-cell">
                <span className="metric-k">Weight w_ij</span>
                <span className="metric-v mono">{selectedEdge.weight.toFixed(2)}</span>
              </div>
              <div className="metric-cell">
                <span className="metric-k">Upstream</span>
                <span className="metric-v mono">{effUp.toFixed(3)}</span>
              </div>
              <div className="metric-cell">
                <span className="metric-k">Flow w·u</span>
                <span className="metric-v mono" style={{ color: getRiskMeta(term * 1.4).color }}>
                  {term.toFixed(3)}
                </span>
              </div>
            </div>

            <div className="inline-slider">
              <label htmlFor="inspector-edge-weight" className="field-label">
                Dependency Weight w_ij (scenario assumption)
              </label>
              <input
                id="inspector-edge-weight"
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={selectedEdge.weight}
                className="nx-range"
                onChange={(e) => setEdgeWeight(selectedEdge.id, parseFloat(e.target.value))}
              />
            </div>

            <div className="edge-jump-row">
              {srcNode && (
                <button
                  type="button"
                  className="btn-secondary btn-compact"
                  onClick={() => selectNode(srcNode.id)}
                >
                  Inspect {srcNode.id}
                </button>
              )}
              {dstNode && (
                <button
                  type="button"
                  className="btn-secondary btn-compact"
                  onClick={() => selectNode(dstNode.id)}
                >
                  Inspect {dstNode.id}
                </button>
              )}
            </div>
          </section>
        )
      })()}

      {/* Ranked Leaderboard */}
      <section className="drawer-section">
        <span className="field-label">Exposure Ranking (NEXUS-X vs. Baseline)</span>
        <div className="rank-table" role="table" aria-label="Node exposure rankings">
          <div className="rank-table-head mono" role="row">
            <span>#</span>
            <span>Node</span>
            <span>x_i</span>
            <span>R_j</span>
            <span>Δ</span>
          </div>
          {exposureSummary.orderedByNexus.slice(0, 8).map((row) => {
            const meta = getRiskMeta(row.combinedExposure)
            const active = selectedNodeId === row.nodeId
            return (
              <button
                key={row.nodeId}
                id={`rank-row-${row.nodeId}`}
                type="button"
                className="rank-table-row mono"
                data-active={active}
                onClick={() => selectNode(row.nodeId)}
              >
                <span>{row.nexusRank}</span>
                <span className="rank-node-id">{row.nodeId}</span>
                <span>{row.localScore.toFixed(2)}</span>
                <span style={{ color: meta.color }}>{row.combinedExposure.toFixed(2)}</span>
                <span data-positive={row.rankShift > 0} className="rank-delta-cell">
                  {row.rankShift > 0 ? `+${row.rankShift}` : row.rankShift}
                </span>
              </button>
            )
          })}
        </div>
      </section>
    </aside>
  )
}
