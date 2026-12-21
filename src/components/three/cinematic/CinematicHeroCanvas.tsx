import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Bloom, EffectComposer } from '@react-three/postprocessing'
import gsap from 'gsap'
import { ArrowRight, BookOpen, FastForward, RotateCcw } from 'lucide-react'
import * as THREE from 'three'
import { isWebGLAvailable, prefersReducedMotion } from '../../../utils/riskColor'
import { AmbientDataParticles } from '../AmbientDataParticles'
import { WebGLErrorBoundary } from '../ErrorBoundary'
import { DigitalTwinMorph } from './DigitalTwinMorph'
import { FuturisticMetroTrain } from './FuturisticMetroTrain'
import { MetroTunnel } from './MetroTunnel'
import {
  ACT_TIMESTAMPS,
  TOTAL_DURATION_SEC,
  createInitialCinematicState,
} from './types'
import type { CinematicAct, CinematicState } from './types'

function CinematicCameraRig({
  stateRef,
  mouseRef,
}: {
  stateRef: React.MutableRefObject<CinematicState>
  mouseRef: React.MutableRefObject<{ x: number; y: number }>
}) {
  const { camera } = useThree()
  const lookTarget = useMemo(() => new THREE.Vector3(), [])

  useFrame((_, rawDelta) => {
    const delta = Math.min(0.05, rawDelta)
    const st = stateRef.current

    // Gentle interactive mouse parallax once in Transform/Reveal acts
    const parallaxAmt = Math.max(0, st.morphProgress) * 1.15
    const scrollLift = st.scrollProgress * 2.8
    const scrollBack = st.scrollProgress * 4.0

    const desiredX = st.camX + mouseRef.current.x * parallaxAmt
    const desiredY = st.camY + mouseRef.current.y * parallaxAmt * 0.55 + scrollLift
    const desiredZ = st.camZ + scrollBack

    camera.position.x = THREE.MathUtils.lerp(camera.position.x, desiredX, Math.min(1, delta * 8))
    camera.position.y = THREE.MathUtils.lerp(camera.position.y, desiredY, Math.min(1, delta * 8))
    camera.position.z = THREE.MathUtils.lerp(camera.position.z, desiredZ, Math.min(1, delta * 8))

    lookTarget.set(st.targetX, st.targetY + st.scrollProgress * 0.6, st.targetZ)
    camera.lookAt(lookTarget)
    camera.rotation.z += st.camRoll

    // Slow continuous digital twin orbit after reveal
    if (st.titleReveal > 0.5 && st.morphProgress > 0.9) {
      st.networkOrbit += delta * 0.08
    }
  })

  return null
}

function CinematicLights({ stateRef }: { stateRef: React.MutableRefObject<CinematicState> }) {
  const ambRef = useRef<THREE.AmbientLight>(null)
  const keyRef = useRef<THREE.DirectionalLight>(null)
  const rimRef = useRef<THREE.DirectionalLight>(null)

  useFrame(() => {
    const st = stateRef.current
    if (ambRef.current) {
      ambRef.current.intensity = 0.08 + st.tunnelLight * 0.25 + st.morphProgress * 0.36
    }
    if (keyRef.current) {
      keyRef.current.intensity = 0.3 + st.tunnelLight * 0.55 + st.morphProgress * 0.7
    }
    if (rimRef.current) {
      rimRef.current.intensity = 0.25 + st.morphProgress * 0.65
    }
  })

  return (
    <>
      <ambientLight ref={ambRef} intensity={0.22} color="#93c5fd" />
      <directionalLight ref={keyRef} position={[12, 16, 14]} intensity={0.9} color="#dbeafe" />
      <directionalLight ref={rimRef} position={[-12, 6, -10]} intensity={0.55} color="#22d3ee" />
    </>
  )
}

interface CinematicHeroCanvasProps {
  onExplore: () => void
  onMethodology: () => void
}

export function CinematicHeroCanvas({ onExplore, onMethodology }: CinematicHeroCanvasProps) {
  const reducedMotion = useMemo(() => prefersReducedMotion(), [])
  const hasWebGL = useMemo(() => isWebGLAvailable(), [])
  const [webglFailed, setWebglFailed] = useState(false)
  const [activeAct, setActiveAct] = useState<CinematicAct>(reducedMotion ? 4 : 1)
  const [showTitle, setShowTitle] = useState(reducedMotion)
  const [progressPct, setProgressPct] = useState(reducedMotion ? 100 : 0)
  const [isMobile, setIsMobile] = useState(false)

  const stateRef = useRef<CinematicState>(createInitialCinematicState())
  const mouseRef = useRef({ x: 0, y: 0 })
  const tlRef = useRef<gsap.core.Timeline | null>(null)
  const containerRef = useRef<HTMLElement>(null)

  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth < 860)
    check()
    window.addEventListener('resize', check)
    return () => window.removeEventListener('resize', check)
  }, [])

  // Build master 4-Act GSAP cinematic timeline
  const buildTimeline = useCallback(() => {
    tlRef.current?.kill()
    const st = stateRef.current
    Object.assign(st, createInitialCinematicState())

    const tl = gsap.timeline({
      onUpdate: () => {
        const t = tl.time()
        const pct = Math.min(100, (t / TOTAL_DURATION_SEC) * 100)
        setProgressPct(pct)
        if (t >= 11.1) {
          setActiveAct(4)
          setShowTitle(true)
        } else if (t >= 7.2) {
          setActiveAct(3)
          setShowTitle(false)
        } else if (t >= 3.2) {
          setActiveAct(2)
          setShowTitle(false)
        } else {
          setActiveAct(1)
          setShowTitle(false)
        }
      },
    })

    // SCENE 1 (0.0 -> 3.4s): Tunnel illuminates, headlights pierce fog, metro approaches
    tl.to(st, { tunnelLight: 1.0, duration: 2.2, ease: 'power2.out' }, 0.0)
    tl.to(st, { trainZ: -20, duration: 3.4, ease: 'power1.inOut' }, 0.0)
    tl.to(
      st,
      { camX: 0.9, camY: 1.85, camZ: 10.6, targetX: 0, targetY: 1.35, targetZ: -18, duration: 3.4, ease: 'power2.inOut' },
      0.0,
    )

    // SCENE 2 (3.4 -> 7.4s): Sleek tracking fly-through alongside rushing futuristic metro
    tl.to(st, { trainZ: -2, trainSpeed: 34, duration: 2.2, ease: 'power1.inOut' }, 3.4)
    tl.to(st, { trainZ: -10, trainSpeed: 12, duration: 1.8, ease: 'power2.out' }, 5.6)
    tl.to(
      st,
      { camX: 5.2, camY: 2.35, camZ: 4.5, targetX: 0, targetY: 1.45, targetZ: -8, camRoll: -0.07, duration: 2.2, ease: 'power2.inOut' },
      3.4,
    )
    tl.to(
      st,
      { camX: 7.4, camY: 3.4, camZ: 1.2, targetX: 0, targetY: 1.8, targetZ: -10, camRoll: 0, duration: 1.8, ease: 'power2.inOut' },
      5.6,
    )

    // SCENE 3 (7.4 -> 11.4s): Tunnel dissolves, train morphs to wireframe hologram, 5-layer twin emerges!
    tl.to(st, { tunnelOpacity: 0, duration: 2.4, ease: 'power2.inOut' }, 7.4)
    tl.to(st, { trainWireframe: 1, trainSpeed: 2, duration: 1.6, ease: 'power2.out' }, 7.4)
    tl.to(st, { morphProgress: 1, duration: 3.0, ease: 'power3.inOut' }, 7.9)
    tl.to(st, { edgeReveal: 1, duration: 2.8, ease: 'power2.out' }, 8.6)
    tl.to(st, { trainOpacity: 0, duration: 1.8, ease: 'power2.in' }, 9.2)
    tl.to(
      st,
      { camX: 12.6, camY: 5.6, camZ: 4.8, targetX: 0, targetY: 2.1, targetZ: -10, duration: 3.8, ease: 'power3.inOut' },
      7.4,
    )

    // SCENE 4 (11.4 -> 13.8s): Hero title reveal & living digital twin interactive vantage
    tl.to(st, { titleReveal: 1, duration: 1.2, ease: 'power2.out' }, 11.4)
    tl.to(
      st,
      { camX: 13.4, camY: 5.9, camZ: 5.8, targetX: 0, targetY: 2.15, targetZ: -10, duration: 2.4, ease: 'power1.out' },
      11.4,
    )

    tlRef.current = tl
    return tl
  }, [])

  const applyFinalHeroState = useCallback(() => {
    tlRef.current?.kill()
    Object.assign(stateRef.current, {
      tunnelLight: 0,
      tunnelOpacity: 0,
      trainZ: -10,
      trainSpeed: 0,
      trainWireframe: 1,
      trainOpacity: 0,
      morphProgress: 1,
      edgeReveal: 1,
      titleReveal: 1,
      camX: 13.4,
      camY: 5.9,
      camZ: 5.8,
      targetX: 0,
      targetY: 2.15,
      targetZ: -10,
      camRoll: 0,
    })
    setActiveAct(4)
    setShowTitle(true)
    setProgressPct(100)
  }, [])

  useEffect(() => {
    if (reducedMotion || !hasWebGL || webglFailed) {
      applyFinalHeroState()
      return
    }
    const tl = buildTimeline()
    return () => {
      tl.kill()
    }
  }, [reducedMotion, hasWebGL, webglFailed, buildTimeline, applyFinalHeroState])

  // Subtle scroll-linked parallax inside the hero band
  useEffect(() => {
    const onScroll = () => {
      const h = window.innerHeight || 720
      stateRef.current.scrollProgress = Math.max(0, Math.min(1, window.scrollY / h))
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (!containerRef.current) return
    const rect = containerRef.current.getBoundingClientRect()
    mouseRef.current.x = ((e.clientX - rect.left) / rect.width) * 2 - 1
    mouseRef.current.y = -(((e.clientY - rect.top) / rect.height) * 2 - 1)
  }

  const handleSkipIntro = () => {
    if (tlRef.current) {
      tlRef.current.progress(1)
    }
    applyFinalHeroState()
  }

  const handleReplay = () => {
    if (reducedMotion) return
    setShowTitle(false)
    setActiveAct(1)
    setProgressPct(0)
    buildTimeline()
  }

  const jumpToAct = (time: number, act: CinematicAct) => {
    if (!tlRef.current) {
      const tl = buildTimeline()
      tl.pause(time)
    }
    tlRef.current?.seek(time, false)
    tlRef.current?.play()
    setActiveAct(act)
    setShowTitle(act === 4)
  }

  const usingFallback = !hasWebGL || webglFailed

  return (
    <section
      ref={containerRef}
      className="cinematic-hero"
      aria-label="NEXUS-X Cinematic 3D Experience"
      onPointerMove={handlePointerMove}
    >
      {/* Full-bleed real-time 3D stage (or WebGL fallback) */}
      <div className="cinematic-canvas-wrap">
        {usingFallback ? (
          <div className="cinematic-fallback">
            <div className="cinematic-fallback-grid" aria-hidden="true" />
            <div className="cinematic-fallback-ring" aria-hidden="true" />
            <div className="cinematic-fallback-ring ring-2" aria-hidden="true" />
          </div>
        ) : (
          <WebGLErrorBoundary
            fallback={
              <div className="cinematic-fallback">
                <div className="cinematic-fallback-ring" aria-hidden="true" />
              </div>
            }
          >
            <Canvas
              dpr={isMobile ? [1, 1.35] : [1, 1.85]}
              camera={{ position: [0.25, 1.5, 15.5], fov: 46, near: 0.1, far: 160 }}
              gl={{ antialias: true, powerPreference: 'high-performance' }}
              onCreated={({ gl }) => {
                gl.toneMapping = THREE.ACESFilmicToneMapping
                gl.toneMappingExposure = 1.08
                gl.domElement.addEventListener('webglcontextlost', (ev) => {
                  ev.preventDefault()
                  setWebglFailed(true)
                })
              }}
            >
              <color attach="background" args={['#030612']} />
              <fogExp2 attach="fog" args={['#030612', 0.019]} />
              <CinematicLights stateRef={stateRef} />
              <MetroTunnel stateRef={stateRef} />
              <FuturisticMetroTrain stateRef={stateRef} />
              <DigitalTwinMorph stateRef={stateRef} />
              <AmbientDataParticles enabled={!reducedMotion} speed={0.7} count={isMobile ? 70 : 160} />
              <CinematicCameraRig stateRef={stateRef} mouseRef={mouseRef} />
              {!isMobile && !reducedMotion && (
                <EffectComposer multisampling={0}>
                  <Bloom mipmapBlur luminanceThreshold={0.78} intensity={0.48} />
                </EffectComposer>
              )}
            </Canvas>
          </WebGLErrorBoundary>
        )}

        {/* Filmic gradient vignette ensuring effortless text legibility */}
        <div className="cinematic-vignette" aria-hidden="true" />
      </div>

      {/* Top-left subtle scene telemetry tag */}
      <div className="cinematic-hud-top">
        <div className="cinematic-act-tag mono">
          <span className="cinematic-live-dot" aria-hidden="true" />
          <span>
            {activeAct === 1 && 'SCENE 01 — UNDERGROUND CORRIDOR'}
            {activeAct === 2 && 'SCENE 02 — AUTONOMOUS METRO APPROACH'}
            {activeAct === 3 && 'SCENE 03 — DIGITAL TWIN TRANSFORMATION'}
            {activeAct === 4 && 'SCENE 04 — NEXUS-X INTELLIGENCE LAYER'}
          </span>
        </div>

        <div className="cinematic-hud-actions">
          {!showTitle ? (
            <button
              id="btn-skip-intro"
              type="button"
              className="cinematic-pill-btn"
              onClick={handleSkipIntro}
            >
              <FastForward size={13} aria-hidden="true" />
              <span>Skip Intro</span>
            </button>
          ) : (
            !reducedMotion && (
              <button
                id="btn-replay-intro"
                type="button"
                className="cinematic-pill-btn"
                onClick={handleReplay}
              >
                <RotateCcw size={13} aria-hidden="true" />
                <span>Replay Intro</span>
              </button>
            )
          )}
        </div>
      </div>

      {/* Cinematic Title Reveal Overlay (Scene 4) */}
      <div
        className="cinematic-title-overlay"
        data-visible={showTitle}
        aria-hidden={!showTitle}
      >
        <span className="cinematic-kicker mono">
          Hackathon on Wheels — Ramanujan Edition • Maths in Motion
        </span>
        <h1 className="cinematic-wordmark">NEXUS-X</h1>
        <p className="cinematic-tagline">
          Uncovering Hidden Dependencies.
          <br />
          Understanding Cascading Risk.
        </p>
        <div className="cinematic-cta-row">
          <button
            id="hero-cta-explorer"
            type="button"
            className="btn-cinematic-primary"
            onClick={onExplore}
            tabIndex={showTitle ? 0 : -1}
          >
            <span>Explore 3D Network</span>
            <ArrowRight size={16} aria-hidden="true" />
          </button>
          <button
            id="hero-cta-methodology"
            type="button"
            className="btn-cinematic-secondary"
            onClick={onMethodology}
            tabIndex={showTitle ? 0 : -1}
          >
            <BookOpen size={15} aria-hidden="true" />
            <span>Discover Our Methodology</span>
          </button>
        </div>
        <p className="cinematic-disclaimer mono">
          SYNTH-METRO-16 • Synthetic Research Prototype • No Real UPMRC Operational Data
        </p>
      </div>

      {/* Chapter Scrubber & Hairline Progress Bar */}
      <div className="cinematic-chapters" role="group" aria-label="Cinematic scene chapters">
        {ACT_TIMESTAMPS.map((item) => (
          <button
            key={item.act}
            id={`cinematic-act-${item.act}`}
            type="button"
            className="chapter-btn mono"
            data-active={activeAct === item.act}
            aria-pressed={activeAct === item.act}
            onClick={() => jumpToAct(item.time, item.act)}
          >
            {item.label}
          </button>
        ))}
      </div>
      <div className="cinematic-progress-track" aria-hidden="true">
        <div className="cinematic-progress-bar" style={{ width: `${progressPct}%` }} />
      </div>
    </section>
  )
}
