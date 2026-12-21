import { RotateCcw } from 'lucide-react'
import { SCENARIO_PRESETS } from '../../data/presets'
import { SUBSYSTEM_META } from '../../data/synthMetro16'
import { useNexusStore } from '../../store/useNexusStore'
import type { AggregatorMode, ExposureMode } from '../../types/graph'
import { getRiskMeta } from '../../utils/riskColor'

const LAYER_LIST: Array<{ layer: number; key: keyof typeof SUBSYSTEM_META }> = [
  { layer: 1, key: 'power' },
  { layer: 2, key: 'communications' },
  { layer: 3, key: 'station' },
  { layer: 4, key: 'signalling' },
  { layer: 5, key: 'operations' },
]

export function ControlDrawer() {
  const graph = useNexusStore((s) => s.graph)
  const presetId = useNexusStore((s) => s.presetId)
  const conditions = useNexusStore((s) => s.conditions)
  const exposureMode = useNexusStore((s) => s.exposureMode)
  const aggregatorMode = useNexusStore((s) => s.aggregatorMode)
  const visibleLayers = useNexusStore((s) => s.visibleLayers)
  const selectedNodeId = useNexusStore((s) => s.selectedNodeId)

  const selectPreset = useNexusStore((s) => s.selectPreset)
  const setExposureMode = useNexusStore((s) => s.setExposureMode)
  const setAggregatorMode = useNexusStore((s) => s.setAggregatorMode)
  const setNodeConditionScore = useNexusStore((s) => s.setNodeConditionScore)
  const toggleLayerVisibility = useNexusStore((s) => s.toggleLayerVisibility)
  const selectNode = useNexusStore((s) => s.selectNode)
  const resetToDefaults = useNexusStore((s) => s.resetToDefaults)

  const activePreset = SCENARIO_PRESETS.find((p) => p.id === presetId) ?? SCENARIO_PRESETS[0]

  return (
    <aside className="explorer-drawer" aria-label="Scenario and model controls">
      <div className="drawer-head">
        <div>
          <span className="drawer-eyebrow">Scenario Inputs</span>
          <h2 className="drawer-title">Synthetic Model Controls</h2>
        </div>
        <button
          id="btn-reset-model"
          type="button"
          className="ctrl-icon-btn"
          title="Reset graph, weights, and scenario to synthetic defaults"
          onClick={resetToDefaults}
        >
          <RotateCcw size={13} />
          <span>Reset</span>
        </button>
      </div>

      {/* Scenario Presets */}
      <section className="drawer-section">
        <label className="field-label" htmlFor="preset-select">
          Synthetic Scenario Preset
        </label>
        <select
          id="preset-select"
          className="field-select"
          value={presetId}
          onChange={(e) => selectPreset(e.target.value)}
        >
          {SCENARIO_PRESETS.map((preset) => (
            <option key={preset.id} value={preset.id}>
              {preset.id === 'hidden_interaction_pdf'
                ? 'Hidden Pair (PDF Hypothetical)'
                : preset.id === 'post_intervention_verification'
                  ? 'Post-Intervention Verification'
                  : preset.name}
            </option>
          ))}
        </select>
        <p className="field-hint">
          {activePreset.isPdfHypothetical && (
            <strong className="tag-inline">PDF Hypothetical • </strong>
          )}
          {activePreset.tagline}
        </p>
      </section>

      {/* Exposure Mode Toggle */}
      <section className="drawer-section">
        <span className="field-label">Exposure Formula Mode</span>
        <div className="segmented-toggle" role="group" aria-label="Exposure calculation mode">
          {(
            [
              { id: 'pdf_single_hop', label: 'PDF Single-Hop' },
              { id: 'cascade_extension', label: 'Cascade Ext.' },
            ] as Array<{ id: ExposureMode; label: string }>
          ).map((opt) => (
            <button
              key={opt.id}
              id={`mode-${opt.id}`}
              type="button"
              className="seg-btn"
              data-active={exposureMode === opt.id}
              aria-pressed={exposureMode === opt.id}
              onClick={() => setExposureMode(opt.id)}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <p className="field-hint">
          {exposureMode === 'pdf_single_hop'
            ? 'Exact PDF §3.C formula using direct parent local condition x_i.'
            : 'Optional multi-hop extension propagating upstream exposure R_i along DAG order.'}
        </p>
      </section>

      {/* System Aggregator S_k */}
      <section className="drawer-section">
        <label className="field-label" htmlFor="aggregator-select">
          System Exposure Aggregator (S_k)
        </label>
        <select
          id="aggregator-select"
          className="field-select"
          value={aggregatorMode}
          onChange={(e) => setAggregatorMode(e.target.value as AggregatorMode)}
        >
          <option value="weighted_mean">Weighted Criticality Mean</option>
          <option value="peak_node">Peak Node Exposure (max R_j)</option>
          <option value="top_level_ops">Top-Level Ops Node (OPS-03)</option>
        </select>
      </section>

      {/* Subsystem Layer Visibility */}
      <section className="drawer-section">
        <span className="field-label">Subsystem Layers</span>
        <div className="layer-toggles">
          {LAYER_LIST.map(({ layer, key }) => {
            const meta = SUBSYSTEM_META[key]
            const active = visibleLayers[layer] !== false
            return (
              <button
                key={key}
                id={`toggle-layer-${layer}`}
                type="button"
                className="layer-chip"
                data-active={active}
                aria-pressed={active}
                onClick={() => toggleLayerVisibility(layer)}
              >
                <span className="layer-chip-dot" style={{ backgroundColor: meta.color }} />
                <span>L{layer} {meta.label}</span>
              </button>
            )
          })}
        </div>
      </section>

      {/* Node Condition Sliders x_i */}
      <section className="drawer-section">
        <div className="field-label-row">
          <span className="field-label" style={{ marginBottom: 0 }}>
            Local Conditions (x_i)
          </span>
          <span className="provenance-chip">Synthetic</span>
        </div>
        <div className="node-sliders-list">
          {graph.nodes.map((node) => {
            const cond = conditions[node.id]
            const score = cond?.score ?? 0
            const meta = getRiskMeta(score)
            const isUser = cond?.provenance === 'user_assumption'
            return (
              <div
                key={node.id}
                className="slider-row"
                data-selected={selectedNodeId === node.id}
              >
                <div className="slider-row-head">
                  <button
                    type="button"
                    className="slider-node-link"
                    onClick={() => selectNode(node.id)}
                  >
                    <span className="mono">{node.id}</span>
                    <span className="slider-node-name">{node.shortLabel}</span>
                    {isUser && <span className="edited-dot" title="User assumption" />}
                  </button>
                  <span className="mono slider-val" style={{ color: meta.color }}>
                    {score.toFixed(2)}
                  </span>
                </div>
                <input
                  id={`slider-cond-${node.id}`}
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={score}
                  aria-label={`Local condition score for ${node.label}`}
                  className="nx-range"
                  onChange={(e) => setNodeConditionScore(node.id, parseFloat(e.target.value))}
                />
              </div>
            )
          })}
        </div>
      </section>
    </aside>
  )
}
