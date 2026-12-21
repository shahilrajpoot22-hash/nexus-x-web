import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { DEFAULT_PRESET_ID, getPresetById } from '../../../data/presets'
import { SUBSYSTEM_META, SYNTH_METRO_16 } from '../../../data/synthMetro16'
import { computeGraphExposure, computePropagationSchedule } from '../../../lib/math'
import { getRiskMeta } from '../../../utils/riskColor'
import { createEdgeCurve } from '../geometryHelpers'
import type { CinematicState } from './types'

interface DigitalTwinMorphProps {
  stateRef: React.MutableRefObject<CinematicState>
}

export function DigitalTwinMorph({ stateRef }: DigitalTwinMorphProps) {
  const rootRef = useRef<THREE.Group>(null)
  const layerRefs = useRef<Array<THREE.Mesh | null>>([])
  const nodeRefs = useRef<Array<THREE.Group | null>>([])
  const haloRefs = useRef<Array<THREE.Mesh | null>>([])
  const edgeMatRefs = useRef<Array<THREE.MeshStandardMaterial | null>>([])
  const pulseRefs = useRef<Array<THREE.Mesh | null>>([])
  const frameRefs = useRef<Array<THREE.LineBasicMaterial | null>>([])

  // Driven strictly by Phase 1 math engine (Hidden Interaction PDF Hypothetical preset)
  const data = useMemo(() => {
    const preset = getPresetById(DEFAULT_PRESET_ID)
    const summary = computeGraphExposure(
      SYNTH_METRO_16,
      preset.conditions,
      'pdf_single_hop',
      'weighted_mean',
    )
    const schedule = computePropagationSchedule(SYNTH_METRO_16, summary, 'pdf_single_hop')
    const nodeMap = new Map(SYNTH_METRO_16.nodes.map((n) => [n.id, n]))

    const edges = SYNTH_METRO_16.edges.map((edge) => {
      const src = nodeMap.get(edge.source)!
      const dst = nodeMap.get(edge.target)!
      const curve = createEdgeCurve(src, dst, edge)
      const geo = new THREE.TubeGeometry(curve, 24, 0.017 + edge.weight * 0.032, 8, false)
      return {
        edge,
        curve,
        geo,
        tier: schedule.edgeTier[edge.id] ?? 'normal',
        flow: schedule.edgeFlow[edge.id] ?? 0,
        start: schedule.edgeWindow[edge.id]?.start ?? 0,
      }
    })

    const frameGeo = (() => {
      const p = new THREE.PlaneGeometry(12.6, 4.3)
      const e = new THREE.EdgesGeometry(p)
      p.dispose()
      return e
    })()

    return { summary, schedule, edges, frameGeo }
  }, [])

  useEffect(() => {
    return () => {
      data.edges.forEach((e) => e.geo.dispose())
      data.frameGeo.dispose()
    }
  }, [data])

  const layers = useMemo(() => Object.values(SUBSYSTEM_META), [])

  useFrame(({ clock }) => {
    const st = stateRef.current
    if (!rootRef.current) return

    const m = st.morphProgress
    rootRef.current.visible = m > 0.005
    if (m <= 0.005) return

    const t = clock.getElapsedTime()
    const easedM = 1 - Math.pow(1 - m, 3)

    // Emerge smoothly upward & rotate subtly once revealed
    rootRef.current.position.y = THREE.MathUtils.lerp(-1.2, 2.2, easedM) + Math.sin(t * 0.55) * 0.12 * easedM
    rootRef.current.rotation.y = st.networkOrbit + Math.sin(t * 0.25) * 0.12 * easedM
    rootRef.current.scale.setScalar(0.55 + 0.45 * easedM)

    // Staggered 5-layer plane unfurl
    layers.forEach((layer, idx) => {
      const plate = layerRefs.current[idx]
      const frame = frameRefs.current[idx]
      const localP = Math.max(0, Math.min(1, (m - idx * 0.1) / 0.55))
      const e = 1 - Math.pow(1 - localP, 3)
      if (plate) {
        plate.position.y = THREE.MathUtils.lerp(0, layer.y - 0.34, e)
        plate.scale.set(0.3 + 0.7 * e, 0.3 + 0.7 * e, 1)
        const mat = plate.material as THREE.MeshPhysicalMaterial
        mat.opacity = 0.14 * e
      }
      if (frame) {
        frame.opacity = 0.46 * e
      }
    })

    // Nodes expand from train centerline into their 5-layer DAG coordinates
    SYNTH_METRO_16.nodes.forEach((node, idx) => {
      const ng = nodeRefs.current[idx]
      const halo = haloRefs.current[idx]
      const res = data.summary.nodes[node.id]
      const combined = res?.combinedExposure ?? 0

      const localP = Math.max(0, Math.min(1, (m - (node.layer - 1) * 0.08) / 0.55))
      const e = 1 - Math.pow(1 - localP, 3)
      if (ng) {
        ng.position.set(
          node.position.x * e,
          node.position.y * e + Math.sin(t * 1.15 + idx * 0.7) * 0.07 * e,
          node.position.z * e,
        )
        ng.scale.setScalar(0.2 + 0.8 * e)
      }
      if (halo) {
        const pulse = combined >= 0.28 ? 1 + Math.sin(t * (2.1 + combined * 2.2) + idx) * 0.09 : 1
        halo.scale.setScalar((0.68 + combined * 0.54) * pulse * e)
      }
    })

    // Edges ignite sequentially in exact DAG dependency order
    data.edges.forEach((item, idx) => {
      const mat = edgeMatRefs.current[idx]
      const pulse = pulseRefs.current[idx]
      const revealP = Math.max(0, Math.min(1, (st.edgeReveal - item.start * 0.65) / 0.35))
      if (mat) {
        const baseOp = item.tier === 'propagated' ? 0.88 : item.tier === 'affected' ? 0.62 : 0.28
        mat.opacity = baseOp * revealP
        mat.emissiveIntensity =
          (item.tier === 'propagated' ? 0.95 : item.tier === 'affected' ? 0.5 : 0.2) * revealP
      }
      if (pulse) {
        const active = revealP > 0.4 && item.tier !== 'normal'
        pulse.visible = active
        if (active) {
          const speed = item.tier === 'propagated' ? 0.58 : 0.36
          const u = (t * speed + idx * 0.19) % 1
          pulse.position.copy(item.curve.getPointAt(u))
        }
      }
    })
  })

  return (
    <group ref={rootRef} position={[0, -1.2, -10]} visible={false}>
      {/* Five translucent floating subsystem planes */}
      {layers.map((layer, idx) => (
        <group key={layer.layer}>
          <mesh
            ref={(el) => {
              layerRefs.current[idx] = el
            }}
            rotation={[-Math.PI / 2, 0, 0]}
            position={[0, layer.y - 0.34, 0]}
          >
            <planeGeometry args={[12.6, 4.3]} />
            <meshPhysicalMaterial
              color={layer.color}
              transparent
              opacity={0}
              roughness={0.3}
              metalness={0.25}
              depthWrite={false}
            />
          </mesh>
          <lineSegments
            geometry={data.frameGeo}
            rotation={[-Math.PI / 2, 0, 0]}
            position={[0, layer.y - 0.34, 0]}
          >
            <lineBasicMaterial
              ref={(el) => {
                frameRefs.current[idx] = el
              }}
              color={layer.color}
              transparent
              opacity={0}
            />
          </lineSegments>
        </group>
      ))}

      {/* 27 curved weighted dependency conduits + flowing energy pulses */}
      {data.edges.map((item, idx) => {
        const color =
          item.tier === 'propagated' ? '#f97316' : item.tier === 'affected' ? '#f59e0b' : '#2563eb'
        return (
          <group key={item.edge.id}>
            <mesh geometry={item.geo}>
              <meshStandardMaterial
                ref={(el) => {
                  edgeMatRefs.current[idx] = el
                }}
                color={color}
                emissive={color}
                emissiveIntensity={0.2}
                transparent
                opacity={0}
              />
            </mesh>
            <mesh
              visible={false}
              ref={(el) => {
                pulseRefs.current[idx] = el
              }}
            >
              <sphereGeometry args={[item.tier === 'propagated' ? 0.115 : 0.085, 10, 10]} />
              <meshBasicMaterial color={item.tier === 'propagated' ? '#fed7aa' : '#67e8f9'} />
            </mesh>
          </group>
        )
      })}

      {/* 16 unique subsystem node geometries with dual core/halo encoding */}
      {SYNTH_METRO_16.nodes.map((node, idx) => {
        const res = data.summary.nodes[node.id]
        const core = getRiskMeta(res?.localScore ?? 0)
        const halo = getRiskMeta(res?.combinedExposure ?? 0)
        return (
          <group
            key={node.id}
            ref={(el) => {
              nodeRefs.current[idx] = el
            }}
          >
            <mesh>
              {node.subsystem === 'power' ? (
                <cylinderGeometry args={[0.34, 0.4, 0.48, 6]} />
              ) : node.subsystem === 'communications' ? (
                <sphereGeometry args={[0.28, 18, 18]} />
              ) : node.subsystem === 'station' ? (
                <boxGeometry args={[0.48, 0.4, 0.48]} />
              ) : node.subsystem === 'signalling' ? (
                <cylinderGeometry args={[0.17, 0.36, 0.72, 4]} />
              ) : (
                <octahedronGeometry args={[0.44, 0]} />
              )}
              <meshStandardMaterial
                color={core.color}
                emissive={core.color}
                emissiveIntensity={0.78}
                metalness={0.45}
                roughness={0.2}
              />
            </mesh>
            {node.subsystem === 'communications' && (
              <mesh rotation={[Math.PI / 3, 0.4, 0]}>
                <torusGeometry args={[0.44, 0.03, 10, 28]} />
                <meshStandardMaterial color="#67e8f9" emissive="#22d3ee" emissiveIntensity={0.65} />
              </mesh>
            )}
            {node.subsystem === 'operations' && (
              <mesh rotation={[Math.PI / 2, 0, 0]}>
                <torusGeometry args={[0.62, 0.03, 10, 32]} />
                <meshStandardMaterial color="#e0f2fe" emissive="#22d3ee" emissiveIntensity={0.75} />
              </mesh>
            )}
            <mesh
              ref={(el) => {
                haloRefs.current[idx] = el
              }}
            >
              <sphereGeometry args={[0.74, 18, 18]} />
              <meshBasicMaterial
                color={halo.color}
                transparent
                opacity={0.14 + (res?.combinedExposure ?? 0) * 0.24}
                depthWrite={false}
              />
            </mesh>
          </group>
        )
      })}
    </group>
  )
}
