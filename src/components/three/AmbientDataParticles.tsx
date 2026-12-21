import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'

interface AmbientDataParticlesProps {
  enabled: boolean
  speed: number
  count?: number
}

/**
 * Instanced ambient data particles gently drifting through the 3D research space.
 * Purely atmospheric depth cue — uses InstancedMesh for a single draw call.
 */
export function AmbientDataParticles({ enabled, speed, count = 140 }: AmbientDataParticlesProps) {
  const meshRef = useRef<THREE.InstancedMesh>(null)
  const dummy = useMemo(() => new THREE.Object3D(), [])

  const seeds = useMemo(() => {
    const data: Array<{
      x: number
      y: number
      z: number
      vy: number
      phase: number
      scale: number
      isCyan: boolean
    }> = []
    // Deterministic seeded layout (no Math.random jitter on render)
    let s = 918273
    const next = () => {
      s = (s * 1664525 + 1013904223) >>> 0
      return s / 4294967296
    }
    for (let i = 0; i < count; i++) {
      data.push({
        x: (next() - 0.5) * 20,
        y: (next() - 0.5) * 11,
        z: (next() - 0.5) * 13,
        vy: 0.14 + next() * 0.24,
        phase: next() * Math.PI * 2,
        scale: 0.025 + next() * 0.032,
        isCyan: next() > 0.35,
      })
    }
    return data
  }, [count])

  useEffect(() => {
    const inst = meshRef.current
    if (!inst) return
    const cyan = new THREE.Color('#22d3ee')
    const blue = new THREE.Color('#3b82f6')
    for (let i = 0; i < count; i++) {
      inst.setColorAt(i, seeds[i].isCyan ? cyan : blue)
    }
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true
  }, [count, seeds])

  useFrame(({ clock }) => {
    const inst = meshRef.current
    if (!inst || !enabled) return
    const t = clock.getElapsedTime() * Math.max(0.25, speed)

    for (let i = 0; i < count; i++) {
      const p = seeds[i]
      const yRange = 11
      const y = ((((p.y + t * p.vy) + yRange / 2) % yRange) + yRange) % yRange - yRange / 2
      const x = p.x + Math.sin(t * 0.35 + p.phase) * 0.28
      const z = p.z + Math.cos(t * 0.3 + p.phase) * 0.22
      dummy.position.set(x, y, z)
      const pulse = p.scale * (0.75 + Math.sin(t * 1.4 + p.phase) * 0.25)
      dummy.scale.setScalar(pulse)
      dummy.updateMatrix()
      inst.setMatrixAt(i, dummy.matrix)
    }
    inst.instanceMatrix.needsUpdate = true
  })

  if (!enabled) return null

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, count]} frustumCulled={false}>
      <octahedronGeometry args={[1, 0]} />
      <meshBasicMaterial transparent opacity={0.42} depthWrite={false} />
    </instancedMesh>
  )
}
