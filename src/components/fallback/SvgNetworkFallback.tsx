import { useMemo } from 'react'
import { SUBSYSTEM_META } from '../../data/synthMetro16'
import { useNexusStore } from '../../store/useNexusStore'
import { getRiskMeta } from '../../utils/riskColor'

const WIDTH = 980
const HEIGHT = 560

const LAYER_Y: Record<number, number> = {
  1: 495,
  2: 392,
  3: 288,
  4: 184,
  5: 80,
}

const LAYER_KEYS: Array<{ layer: number; key: keyof typeof SUBSYSTEM_META }> = [
  { layer: 5, key: 'operations' },
  { layer: 4, key: 'signalling' },
  { layer: 3, key: 'station' },
  { layer: 2, key: 'communications' },
  { layer: 1, key: 'power' },
]

/**
 * Accessible 2D SVG interactive dependency graph fallback.
 * Preserves exact dual encoding (inner core = x_i, outer halo = R_i), curved weighted edges,
 * upstream ancestor-cone highlighting, keyboard focusability, and live Math Core wiring.
 */
export function SvgNetworkFallback({ notice }: { notice?: string }) {
  const graph = useNexusStore((s) => s.graph)
  const exposureSummary = useNexusStore((s) => s.exposureSummary)
  const propagationSchedule = useNexusStore((s) => s.propagationSchedule)
  const animationSpeed = useNexusStore((s) => s.animationSpeed)
  const selectedNodeId = useNexusStore((s) => s.selectedNodeId)
  const selectedEdgeId = useNexusStore((s) => s.selectedEdgeId)
  const hoveredNodeId = useNexusStore((s) => s.hoveredNodeId)
  const activeConeNodeIds = useNexusStore((s) => s.activeConeNodeIds)
  const activeConeEdgeIds = useNexusStore((s) => s.activeConeEdgeIds)
  const propagationPlaying = useNexusStore((s) => s.propagationPlaying)
  const propagationLayer = useNexusStore((s) => s.propagationLayer)
  const visibleLayers = useNexusStore((s) => s.visibleLayers)
  const selectNode = useNexusStore((s) => s.selectNode)
  const selectEdge = useNexusStore((s) => s.selectEdge)
  const setHoveredNode = useNexusStore((s) => s.setHoveredNode)

  const coords = useMemo(() => {
    const map = new Map<string, { x: number; y: number }>()
    const byLayer = new Map<number, typeof graph.nodes>()
    for (const node of graph.nodes) {
      const list = byLayer.get(node.layer) ?? []
      list.push(node)
      byLayer.set(node.layer, list)
    }
    for (const [layer, list] of byLayer.entries()) {
      const sorted = [...list].sort((a, b) => a.position.x - b.position.x)
      const left = 262
      const right = WIDTH - 64
      const span = right - left
      sorted.forEach((node, idx) => {
        const x = sorted.length === 1 ? left + span / 2 : left + (span * idx) / (sorted.length - 1)
        map.set(node.id, { x, y: LAYER_Y[layer] ?? 280 })
      })
    }
    return map
  }, [graph.nodes])

  const hasSelection = selectedNodeId !== null || selectedEdgeId !== null

  return (
    <div className="svg-fallback-wrap" role="region" aria-label="Interactive 2D SVG Metro Dependency Graph">
      {notice && <div className="svg-fallback-notice">{notice}</div>}
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="svg-fallback-canvas"
        role="img"
        aria-label="SYNTH-METRO-16 five-layer dependency graph in 2D mode"
        onClick={(e) => {
          if ((e.target as Element).tagName === 'svg') selectNode(null)
        }}
      >
        <defs>
          <marker
            id="nx-arrow-cyan"
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="5"
            markerHeight="5"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#22d3ee" />
          </marker>
          <marker
            id="nx-arrow-amber"
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="5"
            markerHeight="5"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#f97316" />
          </marker>
        </defs>

        {/* Layer guide bands */}
        {LAYER_KEYS.map(({ layer, key }) => {
          const meta = SUBSYSTEM_META[key]
          const y = LAYER_Y[layer]
          const active = layer <= propagationLayer
          const visible = visibleLayers[layer] !== false
          if (!visible) return null
          return (
            <g key={key} opacity={active ? 1 : 0.35}>
              <rect
                x={204}
                y={y - 34}
                width={WIDTH - 224}
                height={68}
                rx={10}
                fill="#0b1224"
                fillOpacity={0.55}
                stroke={meta.color}
                strokeOpacity={active ? 0.22 : 0.1}
              />
              <circle cx={22} cy={y} r={4} fill={meta.color} />
              <text x={34} y={y + 4} fill="#cbd5e1" fontSize="11" fontFamily="JetBrains Mono, monospace">
                L{layer} {meta.label}
              </text>
            </g>
          )
        })}

        {/* Weighted curved dependency edges */}
        {graph.edges.map((edge) => {
          const srcNode = graph.nodes.find((n) => n.id === edge.source)
          const dstNode = graph.nodes.find((n) => n.id === edge.target)
          if (!srcNode || !dstNode) return null
          if (visibleLayers[srcNode.layer] === false || visibleLayers[dstNode.layer] === false) return null

          const p1 = coords.get(edge.source)!
          const p2 = coords.get(edge.target)!
          const isSameLayer = Math.abs(p1.y - p2.y) < 10
          const d = isSameLayer
            ? `M ${p1.x} ${p1.y} Q ${(p1.x + p2.x) / 2} ${p1.y - 42} ${p2.x} ${p2.y}`
            : `M ${p1.x} ${p1.y} C ${p1.x} ${(p1.y + p2.y) / 2}, ${p2.x} ${(p1.y + p2.y) / 2}, ${p2.x} ${p2.y}`

          const tier = propagationSchedule.edgeTier[edge.id] ?? 'normal'
          const flow = propagationSchedule.edgeFlow[edge.id] ?? 0
          const inCone = activeConeEdgeIds.has(edge.id)
          const isSelected = selectedEdgeId === edge.id
          const isWaveActive = srcNode.layer <= propagationLayer && dstNode.layer <= propagationLayer
          const dimmed = hasSelection && !inCone && tier !== 'propagated'

          const stroke = isSelected
            ? '#22d3ee'
            : tier === 'propagated'
              ? '#f97316'
              : tier === 'affected'
                ? '#f59e0b'
                : '#2563eb'
          const opacity = !isWaveActive ? 0.1 : dimmed ? 0.14 : isSelected ? 0.95 : tier === 'propagated' ? 0.85 : 0.6
          const dashDuration = tier === 'propagated' ? 0.75 / animationSpeed : 1.25 / animationSpeed

          return (
            <g key={edge.id}>
              <path
                d={d}
                fill="none"
                stroke={stroke}
                strokeWidth={1.2 + edge.weight * 2.6}
                strokeOpacity={opacity}
                markerEnd={tier === 'normal' ? 'url(#nx-arrow-cyan)' : 'url(#nx-arrow-amber)'}
                className="svg-edge-hit"
                onClick={(e) => {
                  e.stopPropagation()
                  selectEdge(edge.id)
                }}
              >
                <title>
                  {edge.source} → {edge.target} | tier={tier} | w={edge.weight.toFixed(2)} | flow={flow.toFixed(2)}
                </title>
              </path>
              {propagationPlaying && isWaveActive && !dimmed && tier !== 'normal' && (
                <path
                  d={d}
                  fill="none"
                  stroke={tier === 'propagated' ? '#fdba74' : '#67e8f9'}
                  strokeWidth={tier === 'propagated' ? 2.4 : 1.8}
                  strokeDasharray="6 14"
                  className="svg-pulse-dash"
                  style={{ pointerEvents: 'none', animationDuration: `${dashDuration}s` }}
                />
              )}
            </g>
          )
        })}

        {/* Dual-encoded nodes: outer ring R_i, inner core x_i */}
        {graph.nodes.map((node) => {
          if (visibleLayers[node.layer] === false) return null
          const pos = coords.get(node.id)!
          const res = exposureSummary.nodes[node.id]
          const localX = res?.localScore ?? 0
          const combinedR = res?.combinedExposure ?? 0
          const isWaveActive = node.layer <= propagationLayer

          const coreMeta = getRiskMeta(localX)
          const haloMeta = getRiskMeta(isWaveActive ? combinedR : localX)
          const isSelected = selectedNodeId === node.id
          const isHovered = hoveredNodeId === node.id
          const inCone = activeConeNodeIds.has(node.id)
          const dimmed = hasSelection && !inCone && !isHovered

          const outerRadius = 18 + (isWaveActive ? combinedR : localX) * 10

          return (
            <g
              key={node.id}
              transform={`translate(${pos.x}, ${pos.y})`}
              role="button"
              tabIndex={0}
              aria-label={`${node.id} ${node.label}. Local condition ${localX.toFixed(2)}, Combined exposure ${combinedR.toFixed(2)}.`}
              className="svg-node-btn"
              opacity={dimmed ? 0.25 : 1}
              onClick={(e) => {
                e.stopPropagation()
                selectNode(node.id)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  selectNode(node.id)
                }
              }}
              onMouseEnter={() => setHoveredNode(node.id)}
              onMouseLeave={() => setHoveredNode(null)}
            >
              <circle
                r={outerRadius}
                fill={haloMeta.color}
                fillOpacity={isWaveActive ? 0.16 + combinedR * 0.22 : 0.08}
                stroke={isSelected ? '#22d3ee' : haloMeta.color}
                strokeWidth={isSelected ? 2.4 : 1.3}
              />
              <circle r={11} fill={coreMeta.color} stroke="#050814" strokeWidth={1.5} />
              <rect
                x={-28}
                y={outerRadius + 4}
                width={56}
                height={15}
                rx={4}
                fill="#050814"
                fillOpacity={0.86}
              />
              <text
                y={outerRadius + 14.5}
                textAnchor="middle"
                fill="#f1f5f9"
                fontSize="10"
                fontFamily="JetBrains Mono, monospace"
              >
                {node.id}
              </text>
              <title>
                {node.id}: {node.label} | x={localX.toFixed(2)} | R={combinedR.toFixed(2)} (Baseline #{res?.baselineRank ?? '-'} → NEXUS-X #{res?.nexusRank ?? '-'})
              </title>
            </g>
          )
        })}
      </svg>
    </div>
  )
}
