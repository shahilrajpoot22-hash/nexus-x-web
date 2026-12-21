import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import type { CinematicState } from './types'

const TUNNEL_RADIUS = 5.6
const TUNNEL_LENGTH = 136
const RING_COUNT = 26
const SLEEPER_COUNT = 92
const DUST_COUNT = 160

interface MetroTunnelProps {
  stateRef: React.MutableRefObject<CinematicState>
}

export function MetroTunnel({ stateRef }: MetroTunnelProps) {
  const groupRef = useRef<THREE.Group>(null)
  const shellMatRef = useRef<THREE.MeshStandardMaterial>(null)
  const ribMatRef = useRef<THREE.MeshStandardMaterial>(null)
  const railMatRef = useRef<THREE.MeshStandardMaterial>(null)
  const floorMatRef = useRef<THREE.MeshStandardMaterial>(null)
  const crownStripMatRef = useRef<THREE.MeshBasicMaterial>(null)
  const sideStripMatRef = useRef<THREE.MeshBasicMaterial>(null)
  const sleepersRef = useRef<THREE.InstancedMesh>(null)
  const dustRef = useRef<THREE.InstancedMesh>(null)
  const portalGlowMatRef = useRef<THREE.MeshBasicMaterial>(null)
  const dummy = useMemo(() => new THREE.Object3D(), [])

  const ringPositions = useMemo(() => {
    const arr: number[] = []
    for (let i = 0; i < RING_COUNT; i++) {
      arr.push(-96 + (i * TUNNEL_LENGTH) / (RING_COUNT - 1))
    }
    return arr
  }, [])

  const dustSeeds = useMemo(() => {
    const list: Array<{ x: number; y: number; z: number; speed: number; scale: number }> = []
    let s = 424242
    const next = () => {
      s = (s * 1664525 + 1013904223) >>> 0
      return s / 4294967296
    }
    for (let i = 0; i < DUST_COUNT; i++) {
      const angle = next() * Math.PI * 1.25 - Math.PI * 0.125
      const r = 1.6 + next() * 3.5
      list.push({
        x: Math.cos(angle) * r,
        y: Math.max(0.15, Math.sin(angle) * r + 0.5),
        z: -80 + next() * 115,
        speed: 0.4 + next() * 1.1,
        scale: 0.022 + next() * 0.036,
      })
    }
    return list
  }, [])

  useEffect(() => {
    const mesh = sleepersRef.current
    if (!mesh) return
    for (let i = 0; i < SLEEPER_COUNT; i++) {
      const z = -92 + i * 1.4
      dummy.position.set(0, -0.14, z)
      dummy.rotation.set(0, 0, 0)
      dummy.scale.set(1, 1, 1)
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)
    }
    mesh.instanceMatrix.needsUpdate = true
  }, [dummy])

  useFrame(({ clock }) => {
    const st = stateRef.current
    const vis = st.tunnelOpacity > 0.015
    if (groupRef.current) groupRef.current.visible = vis
    if (!vis) return

    const op = st.tunnelOpacity
    const light = st.tunnelLight
    const t = clock.getElapsedTime()

    if (shellMatRef.current) {
      shellMatRef.current.opacity = op * 0.94
      shellMatRef.current.emissiveIntensity = 0.06 * light * op
    }
    if (ribMatRef.current) {
      ribMatRef.current.opacity = op * 0.96
    }
    if (railMatRef.current) {
      railMatRef.current.opacity = op
    }
    if (floorMatRef.current) {
      floorMatRef.current.opacity = op * 0.95
    }
    if (crownStripMatRef.current) {
      const shimmer = 0.85 + Math.sin(t * 2.4) * 0.12
      crownStripMatRef.current.opacity = light * op * 0.9 * shimmer
    }
    if (sideStripMatRef.current) {
      sideStripMatRef.current.opacity = light * op * 0.7
    }
    if (portalGlowMatRef.current) {
      portalGlowMatRef.current.opacity = light * op * 0.35
    }

    if (sleepersRef.current) {
      const sMat = sleepersRef.current.material as THREE.MeshStandardMaterial
      sMat.opacity = op
    }

    if (dustRef.current) {
      const dMat = dustRef.current.material as THREE.MeshBasicMaterial
      dMat.opacity = light * op * 0.55
      for (let i = 0; i < DUST_COUNT; i++) {
        const p = dustSeeds[i]
        const zOffset = ((p.z + t * (st.trainSpeed * 0.16 * p.speed + 0.6)) + 80) % 115 - 80
        dummy.position.set(p.x, p.y, zOffset)
        dummy.scale.setScalar(p.scale)
        dummy.updateMatrix()
        dustRef.current.setMatrixAt(i, dummy.matrix)
      }
      dustRef.current.instanceMatrix.needsUpdate = true
    }
  })

  return (
    <group ref={groupRef}>
      {/* Main cylindrical tunnel shell (rendered from inside) */}
      <mesh position={[0, 1.4, -28]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[TUNNEL_RADIUS, TUNNEL_RADIUS, TUNNEL_LENGTH, 36, 1, true]} />
        <meshStandardMaterial
          ref={shellMatRef}
          color="#060d20"
          emissive="#0b2447"
          emissiveIntensity={0.05}
          roughness={0.82}
          metalness={0.35}
          side={THREE.BackSide}
          transparent
        />
      </mesh>

      {/* Reflective dark trackbed floor */}
      <mesh position={[0, -0.22, -28]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[10.5, TUNNEL_LENGTH]} />
        <meshStandardMaterial
          ref={floorMatRef}
          color="#050b1a"
          roughness={0.28}
          metalness={0.72}
          transparent
        />
      </mesh>

      {/* Twin gleaming steel rails */}
      {[-0.78, 0.78].map((rx) => (
        <mesh key={rx} position={[rx, -0.04, -28]}>
          <boxGeometry args={[0.09, 0.11, TUNNEL_LENGTH]} />
          <meshStandardMaterial
            ref={rx < 0 ? railMatRef : undefined}
            color="#93c5fd"
            emissive="#1e40af"
            emissiveIntensity={0.22}
            metalness={0.94}
            roughness={0.18}
            transparent
          />
        </mesh>
      ))}

      {/* Subtle third rail power strip */}
      <mesh position={[1.38, 0.02, -28]}>
        <boxGeometry args={[0.06, 0.08, TUNNEL_LENGTH]} />
        <meshBasicMaterial color="#22d3ee" transparent opacity={0.45} />
      </mesh>

      {/* Concrete sleepers (single draw call InstancedMesh) */}
      <instancedMesh ref={sleepersRef} args={[undefined, undefined, SLEEPER_COUNT]}>
        <boxGeometry args={[2.55, 0.09, 0.24]} />
        <meshStandardMaterial color="#111d36" roughness={0.86} metalness={0.2} transparent />
      </instancedMesh>

      {/* Repeating steel structural tunnel ribs */}
      {ringPositions.map((z, idx) => (
        <group key={z} position={[0, 1.4, z]}>
          <mesh rotation={[0, 0, 0]}>
            <torusGeometry args={[TUNNEL_RADIUS - 0.16, 0.16, 8, 32]} />
            <meshStandardMaterial
              ref={idx === 0 ? ribMatRef : undefined}
              color="#0f1d3a"
              metalness={0.78}
              roughness={0.34}
              transparent
            />
          </mesh>
          {/* Side accent telemetry light bars on every second rib */}
          {idx % 2 === 0 && (
            <>
              <mesh position={[-4.55, 0.65, 0]} rotation={[0, Math.PI / 2, 0]}>
                <boxGeometry args={[0.12, 1.5, 0.06]} />
                <meshBasicMaterial
                  ref={idx === 0 ? sideStripMatRef : undefined}
                  color="#22d3ee"
                  transparent
                  opacity={0.7}
                />
              </mesh>
              <mesh position={[4.55, 0.65, 0]} rotation={[0, Math.PI / 2, 0]}>
                <boxGeometry args={[0.12, 1.5, 0.06]} />
                <meshBasicMaterial color="#3b82f6" transparent opacity={0.55} />
              </mesh>
            </>
          )}
        </group>
      ))}

      {/* Twin overhead glowing linear LED strips running down the crown */}
      {[-1.55, 1.55].map((lx) => (
        <mesh key={lx} position={[lx, 5.42, -28]}>
          <boxGeometry args={[0.08, 0.06, TUNNEL_LENGTH]} />
          <meshBasicMaterial
            ref={lx < 0 ? crownStripMatRef : undefined}
            color="#38bdf8"
            transparent
            opacity={0.8}
          />
        </mesh>
      ))}

      {/* Distant vanishing-point cyan portal glow */}
      <mesh position={[0, 1.8, -94]}>
        <circleGeometry args={[5.2, 32]} />
        <meshBasicMaterial ref={portalGlowMatRef} color="#0ea5e9" transparent opacity={0.35} />
      </mesh>

      {/* Atmospheric drifting tunnel dust/spark specks */}
      <instancedMesh ref={dustRef} args={[undefined, undefined, DUST_COUNT]}>
        <octahedronGeometry args={[1, 0]} />
        <meshBasicMaterial color="#a5f3fc" transparent opacity={0.5} depthWrite={false} />
      </instancedMesh>
    </group>
  )
}
