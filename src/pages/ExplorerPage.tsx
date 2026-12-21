import { useEffect, useState } from 'react'
import {
  Box,
  Compass,
  Eye,
  EyeOff,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Share2,
} from 'lucide-react'
import { ControlDrawer } from '../components/explorer/ControlDrawer'
import { InspectorDrawer } from '../components/explorer/InspectorDrawer'
import { WorkflowRail } from '../components/explorer/WorkflowRail'
import { SvgNetworkFallback } from '../components/fallback/SvgNetworkFallback'
import { WebGLErrorBoundary } from '../components/three/ErrorBoundary'
import { MetroScene } from '../components/three/MetroScene'
import { useNexusStore } from '../store/useNexusStore'
import { isWebGLAvailable } from '../utils/riskColor'

function useIsCompactViewport(breakpointPx = 1220): boolean {
  const [compact, setCompact] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth <= breakpointPx : false,
  )

  useEffect(() => {
    const mq = window.matchMedia(`(max-width: ${breakpointPx}px)`)
    const update = () => setCompact(mq.matches)
    update()
    mq.addEventListener('change', update)
    return () => mq.removeEventListener('change', update)
  }, [breakpointPx])

  return compact
}

export default function ExplorerPage() {
  const viewportMode = useNexusStore((s) => s.viewportMode)
  const setViewportMode = useNexusStore((s) => s.setViewportMode)
  const requestCameraPreset = useNexusStore((s) => s.requestCameraPreset)
  const showLabels = useNexusStore((s) => s.showLabels)
  const toggleLabels = useNexusStore((s) => s.toggleLabels)
  const showParticles = useNexusStore((s) => s.showParticles)
  const toggleParticles = useNexusStore((s) => s.toggleParticles)
  const reduceMotionUser = useNexusStore((s) => s.reduceMotionUser)
  const toggleReduceMotion = useNexusStore((s) => s.toggleReduceMotion)

  const [webglLost, setWebglLost] = useState(false)
  const [webglSupported] = useState(() => isWebGLAvailable())
  const [leftOpen, setLeftOpen] = useState(true)
  const [rightOpen, setRightOpen] = useState(true)
  const [mobileTab, setMobileTab] = useState<'controls' | 'inspector'>('inspector')
  const isCompact = useIsCompactViewport(1220)

  const using2D = viewportMode === '2d' || !webglSupported || webglLost
  const fallbackNotice = !webglSupported
    ? 'WebGL is unavailable on this browser/device — displaying interactive 2D SVG fallback.'
    : webglLost
      ? 'WebGL rendering context was interrupted — switched smoothly to interactive 2D SVG mode.'
      : undefined

  return (
    <div className="explorer-page">
      <WorkflowRail />

      <div
        className="explorer-workspace"
        data-left-open={!isCompact && leftOpen}
        data-right-open={!isCompact && rightOpen}
      >
        {/* Left Control Drawer (Desktop only mount to prevent duplicate DOM IDs) */}
        {!isCompact && leftOpen && (
          <div className="desktop-drawer-slot">
            <ControlDrawer />
          </div>
        )}

        {/* Center 3D / 2D Interactive Viewport */}
        <section className="explorer-viewport-card" aria-label="Interactive metro dependency network viewport">
          <div className="viewport-toolbar">
            <div className="toolbar-group">
              {!isCompact && (
                <button
                  id="btn-toggle-left-drawer"
                  type="button"
                  className="ctrl-icon-btn"
                  aria-label={leftOpen ? 'Collapse controls drawer' : 'Expand controls drawer'}
                  onClick={() => setLeftOpen((v) => !v)}
                >
                  {leftOpen ? <PanelLeftClose size={14} /> : <PanelLeftOpen size={14} />}
                </button>
              )}

              <div className="segmented-toggle compact" role="group" aria-label="Viewport rendering mode">
                <button
                  id="btn-mode-3d"
                  type="button"
                  className="seg-btn"
                  data-active={!using2D}
                  disabled={!webglSupported}
                  onClick={() => {
                    setWebglLost(false)
                    setViewportMode('3d')
                  }}
                >
                  <Box size={13} aria-hidden="true" />
                  <span>3D</span>
                </button>
                <button
                  id="btn-mode-2d"
                  type="button"
                  className="seg-btn"
                  data-active={using2D}
                  onClick={() => setViewportMode('2d')}
                >
                  <Share2 size={13} aria-hidden="true" />
                  <span>2D SVG</span>
                </button>
              </div>
            </div>

            {!using2D && (
              <div className="toolbar-group" role="group" aria-label="Camera presets and scene options">
                <Compass size={13} className="toolbar-icon-muted" aria-hidden="true" />
                <button
                  id="cam-isometric"
                  type="button"
                  className="cam-btn"
                  onClick={() => requestCameraPreset('isometric')}
                >
                  Iso
                </button>
                <button
                  id="cam-top"
                  type="button"
                  className="cam-btn"
                  onClick={() => requestCameraPreset('top')}
                >
                  Top
                </button>
                <button
                  id="cam-side"
                  type="button"
                  className="cam-btn"
                  onClick={() => requestCameraPreset('side')}
                >
                  Layers
                </button>
                <button
                  id="cam-reset"
                  type="button"
                  className="cam-btn"
                  title="Reset camera to default framing"
                  onClick={() => requestCameraPreset('reset')}
                >
                  Reset
                </button>
                <button
                  id="cam-labels"
                  type="button"
                  className="ctrl-icon-btn"
                  aria-label={showLabels ? 'Hide 3D labels' : 'Show 3D labels'}
                  onClick={toggleLabels}
                >
                  {showLabels ? <Eye size={13} /> : <EyeOff size={13} />}
                  <span className="hide-xs">Labels</span>
                </button>
                <button
                  id="cam-particles"
                  type="button"
                  className="cam-btn"
                  data-active={showParticles}
                  aria-pressed={showParticles}
                  title="Toggle ambient 3D data particles"
                  onClick={toggleParticles}
                >
                  Pts
                </button>
                <button
                  id="cam-reduce-motion"
                  type="button"
                  className="cam-btn"
                  data-active={reduceMotionUser}
                  aria-pressed={reduceMotionUser}
                  title="Toggle reduced motion mode"
                  onClick={toggleReduceMotion}
                >
                  {reduceMotionUser ? 'Static' : 'Motion'}
                </button>
              </div>
            )}

            {!isCompact && (
              <button
                id="btn-toggle-right-drawer"
                type="button"
                className="ctrl-icon-btn"
                aria-label={rightOpen ? 'Collapse inspector drawer' : 'Expand inspector drawer'}
                onClick={() => setRightOpen((v) => !v)}
              >
                {rightOpen ? <PanelRightClose size={14} /> : <PanelRightOpen size={14} />}
              </button>
            )}
          </div>

          <div className="viewport-canvas-stage">
            {using2D ? (
              <SvgNetworkFallback notice={fallbackNotice} />
            ) : (
              <WebGLErrorBoundary
                fallback={
                  <SvgNetworkFallback notice="3D renderer encountered an error — switched to interactive 2D SVG fallback." />
                }
              >
                <MetroScene onContextLost={() => setWebglLost(true)} />
              </WebGLErrorBoundary>
            )}

            {/* Dual-Encoding & 3-Tier Connection Legend */}
            <div className="viewport-legend" aria-label="Visual encoding and connection legend">
              <div className="legend-item">
                <span className="legend-core-swatch" aria-hidden="true" />
                <span>Core: x_i</span>
              </div>
              <div className="legend-item">
                <span className="legend-halo-swatch" aria-hidden="true" />
                <span>Halo: R_j</span>
              </div>
              <div className="legend-divider" aria-hidden="true" />
              <div className="legend-item">
                <span className="legend-line-swatch" style={{ backgroundColor: '#2563eb' }} />
                <span>Normal</span>
              </div>
              <div className="legend-item">
                <span className="legend-line-swatch" style={{ backgroundColor: '#f59e0b' }} />
                <span>Affected</span>
              </div>
              <div className="legend-item">
                <span className="legend-line-swatch legend-line-hot" style={{ backgroundColor: '#f97316' }} />
                <span>Propagated</span>
              </div>
            </div>
          </div>
        </section>

        {/* Right Inspector Drawer (Desktop only mount to prevent duplicate DOM IDs) */}
        {!isCompact && rightOpen && (
          <div className="desktop-drawer-slot">
            <InspectorDrawer />
          </div>
        )}
      </div>

      {/* Mobile / Tablet Tabbed Drawers (mounted ONLY when compact) */}
      {isCompact && (
        <div className="mobile-explorer-panels">
          <div className="segmented-toggle" role="tablist" aria-label="Mobile explorer panels">
            <button
              id="mobile-panel-inspector"
              type="button"
              role="tab"
              aria-selected={mobileTab === 'inspector'}
              className="seg-btn"
              data-active={mobileTab === 'inspector'}
              onClick={() => setMobileTab('inspector')}
            >
              Risk &amp; Inspector
            </button>
            <button
              id="mobile-panel-controls"
              type="button"
              role="tab"
              aria-selected={mobileTab === 'controls'}
              className="seg-btn"
              data-active={mobileTab === 'controls'}
              onClick={() => setMobileTab('controls')}
            >
              Scenario Controls
            </button>
          </div>
          {mobileTab === 'inspector' ? <InspectorDrawer /> : <ControlDrawer />}
        </div>
      )}
    </div>
  )
}
