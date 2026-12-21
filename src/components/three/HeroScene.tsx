import { useMemo, useRef } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import { Bloom, EffectComposer } from '@react-three/postprocessing'
import * as THREE from 'three'
import { DEFAULT_PRESET_ID, getPresetById } from '../../data/presets'
import { SUBSYSTEM_META, SYNTH_METRO_16 } from '../../data/synthMetro16'
import { computeGraphExposure, computePropagationSchedule } from '../../lib/math'
import { getRiskMeta, isWebGLAvailable, prefersReducedMotion } from '../../utils/riskColor'
import { AmbientDataParticles } from './AmbientDataParticles'
import { WebGLErrorBoundary } from './ErrorBoundary'
import { createEdgeCurve } from './geometryHelpers'

function HeroKineticStack({ reducedMotion }: { reducedMotion: boolean }) {
  const rootRef = useRef<THREE.Group>(null)
  const pulseRefs = useRef<Array<THREE.Mesh | null>>([])

  const data = useMemo(() => {
    const preset = getPresetById(DEFAULT_PRESET_ID)
    const summary = computeGraphExposure(SYNTH_METRO_16, preset.conditions, 'pdf_single_hop', 'weighted_mean')
    const schedule = computePropagationSchedule(SYNTH_METRO_16, summary, 'pdf_single_hop')
    const nodeMap = new Map(SYNTH_METRO_16.nodes.map((n) => [n.id, n]))
    const edges = SYNTH_METRO_16.edges.map((edge) => {
      const src = nodeMap.get(edge.source)!
      const dst = nodeMap.get(edge.target)!
      const curve = createEdgeCurve(src, dst, edge)
      const geo = new THREE.TubeGeometry(curve, 22, 0.015 + edge.weight * 0.03, 7, false)
      return {
        edge,
        curve,
        geo,
        tier: schedule.edgeTier[edge.id] ?? 'normal',
        flow: schedule.edgeFlow[edge.id] ?? 0,
      }
    })
    return { summary, edges }
  }, [])

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime()
    if (rootRef.current && !reducedMotion) {
      rootRef.current.rotation.y = t * 0.14
      rootRef.current.position.y = Math.sin(t * 0.55) * 0.16
    }

    if (!reducedMotion) {
      for (let i = 0; i < data.edges.length; i++) {
        const mesh = pulseRefs.current[i]
        const e = data.edges[i]
        if (!mesh || e.tier === 'normal') continue
        const speed = e.tier === 'propagated' ? 0.52 : 0.3
        const u = (t * speed + i * 0.17) % 1
        mesh.position.copy(e.curve.getPointAt(u))
      }
    }
  })

  const layers = Object.values(SUBSYSTEM_META)

  return (
    <group ref={rootRef} scale={0.92}>
      {layers.map((layer) => (
        <mesh key={layer.layer} rotation={[-Math.PI / 2, 0, 0]} position={[0, layer.y - 0.34, 0]}>
          <planeGeometry args={[12.2, 4.1]} />
          <meshBasicMaterial
            color={layer.color}
            transparent
            opacity={0.045}
            wireframe={false}
            depthWrite={false}
          />
        </mesh>
      ))}

      {data.edges.map((item, idx) => {
        const color =
          item.tier === 'propagated' ? '#f97316' : item.tier === 'affected' ? '#f59e0b' : '#2563eb'
        return (
          <group key={item.edge.id}>
            <mesh geometry={item.geo}>
              <meshStandardMaterial
                color={color}
                emissive={color}
                emissiveIntensity={item.tier === 'propagated' ? 0.85 : item.tier === 'affected' ? 0.45 : 0.18}
                transparent
                opacity={item.tier === 'propagated' ? 0.85 : item.tier === 'affected' ? 0.58 : 0.28}
              />
            </mesh>
            {item.tier !== 'normal' && (
              <mesh
                ref={(el) => {
                  pulseRefs.current[idx] = el
                }}
              >
                <sphereGeometry args={[item.tier === 'propagated' ? 0.11 : 0.08, 10, 10]} />
                <meshBasicMaterial color={item.tier === 'propagated' ? '#fed7aa' : '#67e8f9'} />
              </mesh>
            )}
          </group>
        )
      })}

      {SYNTH_METRO_16.nodes.map((node) => {
        const res = data.summary.nodes[node.id]
        const core = getRiskMeta(res?.localScore ?? 0)
        const halo = getRiskMeta(res?.combinedExposure ?? 0)
        return (
          <group key={node.id} position={[node.position.x, node.position.y, node.position.z]}>
            <mesh>
              {node.subsystem === 'power' ? (
                <cylinderGeometry args={[0.3, 0.36, 0.44, 6]} />
              ) : node.subsystem === 'operations' ? (
                <octahedronGeometry args={[0.42, 0]} />
              ) : node.subsystem === 'signalling' ? (
                <cylinderGeometry args={[0.16, 0.34, 0.65, 4]} />
              ) : (
                <sphereGeometry args={[0.28, 16, 16]} />
              )}
              <meshStandardMaterial
                color={core.color}
                emissive={core.color}
                emissiveIntensity={0.65}
                metalness={0.4}
                roughness={0.22}
              />
            </mesh>
            <mesh scale={0.7 + (res?.combinedExposure ?? 0) * 0.52}>
              <sphereGeometry args={[0.72, 16, 16]} />
              <meshBasicMaterial
                color={halo.color}
                transparent
                opacity={0.14 + (res?.combinedExposure ?? 0) * 0.22}
                depthWrite={false}
              />
            </mesh>
          </group>
        )
      })}
    </group>
  )
}

export function HeroScene() {
  const reducedMotion = useMemo(() => prefersReducedMotion(), [])
  const hasWebGL = useMemo(() => isWebGLAvailable(), [])

  if (!hasWebGL) {
    return (
      <div className="hero-3d-fallback" aria-hidden="true">
        <div className="hero-fallback-ring" />
        <div className="hero-fallback-core mono">SYNTH-METRO-16</div>
      </div>
    )
  }

  return (
    <WebGLErrorBoundary
      fallback={
        <div className="hero-3d-fallback" aria-hidden="true">
          <div className="hero-fallback-core mono">SYNTH-METRO-16</div>
        </div>
      }
    >
      <Canvas
        dpr={[1, 1.5]}
        camera={{ position: [12.5, 4.2, 13.8], fov: 42 }}
        gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
        aria-label="Animated 3D preview of SYNTH-METRO-16 synthetic metro network"
      >
        <ambientLight intensity={0.45} />
        <directionalLight position={[10, 14, 10]} intensity={1.1} color="#dbeafe" />
        <directionalLight position={[-10, 4, -8]} intensity={0.5} color="#22d3ee" />
        <HeroKineticStack reducedMotion={reducedMotion} />
        <AmbientDataParticles enabled={!reducedMotion} speed={0.8} count={90} />
        {!reducedMotion && (
          <EffectComposer multisampling={0}>
            <Bloom mipmapBlur luminanceThreshold={0.9} intensity={0.35} />
          </EffectComposer>
        )}
      </Canvas>
    </WebGLErrorBoundary>
  )
}
