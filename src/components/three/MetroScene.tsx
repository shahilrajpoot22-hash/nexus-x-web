import { useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Html, OrbitControls } from '@react-three/drei'
import { Bloom, EffectComposer } from '@react-three/postprocessing'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import * as THREE from 'three'
import { SUBSYSTEM_META } from '../../data/synthMetro16'
import type { ConnectionTier } from '../../lib/math/propagation'
import { useNexusStore } from '../../store/useNexusStore'
import type { DependencyEdge, MetroNode } from '../../types/graph'
import { getRiskMeta, prefersReducedMotion } from '../../utils/riskColor'
import {
  CAMERA_PRESETS,
  computeLayerFocusCamera,
  computeNodeFocusCamera,
  createEdgeCurve,
} from './geometryHelpers'
import { AmbientDataParticles } from './AmbientDataParticles'

const LAYER_ORDER: Array<{ layer: 1 | 2 | 3 | 4 | 5; key: keyof typeof SUBSYSTEM_META }> = [
  { layer: 1, key: 'power' },
  { layer: 2, key: 'communications' },
  { layer: 3, key: 'station' },
  { layer: 4, key: 'signalling' },
  { layer: 5, key: 'operations' },
]

/** Shared mutable animation clock avoiding React re-renders inside useFrame */
interface AnimClockRef {
  wave: number // 0..1 topological propagation progress
  entrance: number // 0..1 staggered layer entrance progress
  simTime: number // continuous running simulation time scaled by animationSpeed
}

const WAVE_DURATION_SEC = 3.8
const ENTRANCE_DURATION_SEC = 1.05

function AbstractCorridorFloor({ clockRef }: { clockRef: React.MutableRefObject<AnimClockRef> }) {
  const ringARef = useRef<THREE.Mesh>(null)
  const ringBRef = useRef<THREE.Mesh>(null)

  const trackLinesGeo = useMemo(() => {
    const points: THREE.Vector3[] = []
    for (const z of [-2.2, -1.6, 1.6, 2.2]) {
      points.push(new THREE.Vector3(-9.5, -5.55, z), new THREE.Vector3(9.5, -5.55, z))
    }
    for (let x = -8; x <= 8; x += 2) {
      points.push(new THREE.Vector3(x, -5.55, -2.5), new THREE.Vector3(x, -5.55, 2.5))
    }
    return new THREE.BufferGeometry().setFromPoints(points)
  }, [])

  useEffect(() => () => trackLinesGeo.dispose(), [trackLinesGeo])

  useFrame(() => {
    const t = clockRef.current.simTime
    if (ringARef.current) {
      const mat = ringARef.current.material as THREE.MeshBasicMaterial
      mat.opacity = 0.1 + Math.sin(t * 0.9) * 0.05
      ringARef.current.scale.setScalar(1 + Math.sin(t * 0.6) * 0.015)
    }
    if (ringBRef.current) {
      const mat = ringBRef.current.material as THREE.MeshBasicMaterial
      mat.opacity = 0.08 + Math.cos(t * 0.7) * 0.04
    }
  })

  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -5.6, 0]} receiveShadow>
        <planeGeometry args={[34, 20]} />
        <meshStandardMaterial color="#070c1c" roughness={0.95} metalness={0.1} />
      </mesh>
      <lineSegments geometry={trackLinesGeo}>
        <lineBasicMaterial color="#1d3566" transparent opacity={0.42} />
      </lineSegments>
      <mesh ref={ringARef} rotation={[-Math.PI / 2, 0, 0]} position={[0, -5.58, 0]}>
        <ringGeometry args={[5.8, 5.9, 64]} />
        <meshBasicMaterial color="#22d3ee" transparent opacity={0.14} />
      </mesh>
      <mesh ref={ringBRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, -5.58, 0]}>
        <ringGeometry args={[8.2, 8.28, 64]} />
        <meshBasicMaterial color="#2563eb" transparent opacity={0.1} />
      </mesh>
    </group>
  )
}

function LayerPlate({
  layer,
  subsystemKey,
  active,
  visible,
  showLabels,
  clockRef,
}: {
  layer: 1 | 2 | 3 | 4 | 5
  subsystemKey: keyof typeof SUBSYSTEM_META
  active: boolean
  visible: boolean
  showLabels: boolean
  clockRef: React.MutableRefObject<AnimClockRef>
}) {
  const meta = SUBSYSTEM_META[subsystemKey]
  const width = 12.6
  const depth = 4.3
  const groupRef = useRef<THREE.Group>(null)
  const plateMatRef = useRef<THREE.MeshPhysicalMaterial>(null)
  const frameMatRef = useRef<THREE.LineBasicMaterial>(null)

  const frameGeo = useMemo(() => {
    const plane = new THREE.PlaneGeometry(width, depth)
    const edges = new THREE.EdgesGeometry(plane)
    plane.dispose()
    return edges
  }, [])

  useEffect(() => () => frameGeo.dispose(), [frameGeo])

  useFrame((_, delta) => {
    if (!groupRef.current) return
    // Staggered bottom-to-top entrance glide (L1 enters first, L5 last)
    const delay = (layer - 1) * 0.14
    const raw = (clockRef.current.entrance - delay) / 0.44
    const enter = Math.max(0, Math.min(1, raw))
    const eased = 1 - Math.pow(1 - enter, 3)

    const baseY = meta.y - 0.34
    const targetY = baseY - (1 - eased) * 1.4
    groupRef.current.position.y = THREE.MathUtils.lerp(
      groupRef.current.position.y,
      targetY,
      Math.min(1, delta * 9),
    )

    if (plateMatRef.current) {
      const targetOpacity = visible ? (active ? 0.24 : 0.08) * eased : 0
      plateMatRef.current.opacity = THREE.MathUtils.lerp(
        plateMatRef.current.opacity,
        targetOpacity,
        Math.min(1, delta * 7),
      )
    }

    if (frameMatRef.current) {
      const targetLineOpacity = visible ? (active ? 0.42 : 0.15) * eased : 0
      frameMatRef.current.opacity = THREE.MathUtils.lerp(
        frameMatRef.current.opacity,
        targetLineOpacity,
        Math.min(1, delta * 7),
      )
    }
  })

  if (!visible) return null

  return (
    <group ref={groupRef} position={[0, meta.y - 1.6, 0]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[width, depth]} />
        <meshPhysicalMaterial
          ref={plateMatRef}
          color={active ? '#0e1f40' : '#081022'}
          transparent
          opacity={0.01}
          roughness={0.35}
          metalness={0.2}
          depthWrite={false}
        />
      </mesh>
      <lineSegments geometry={frameGeo} rotation={[-Math.PI / 2, 0, 0]}>
        <lineBasicMaterial
          ref={frameMatRef}
          color={active ? meta.color : '#334155'}
          transparent
          opacity={0.01}
        />
      </lineSegments>
      {showLabels && (
        <Html
          position={[-width / 2 + 0.15, layer === 1 ? 0.45 : 0.08, depth / 2 + 0.2]}
          center
          zIndexRange={[10, 0]}
          style={{ pointerEvents: 'none', userSelect: 'none' }}
        >
          <div className="scene-layer-tag" style={{ opacity: active ? 0.94 : 0.35 }}>
            <span className="scene-layer-dot" style={{ backgroundColor: meta.color }} />
            <span>
              L{layer} {meta.label}
            </span>
          </div>
        </Html>
      )}
    </group>
  )
}

function DistinctSubsystemCore({
  subsystem,
  coreMatRef,
  ringRef,
}: {
  subsystem: MetroNode['subsystem']
  coreMatRef: React.RefObject<THREE.MeshStandardMaterial | null>
  ringRef?: React.RefObject<THREE.Mesh | null>
}) {
  if (subsystem === 'power') {
    return (
      <mesh>
        <cylinderGeometry args={[0.34, 0.40, 0.48, 6]} />
        <meshStandardMaterial
          ref={coreMatRef}
          color="#22d3ee"
          emissive="#22d3ee"
          emissiveIntensity={0.45}
          metalness={0.45}
          roughness={0.25}
        />
      </mesh>
    )
  }

  if (subsystem === 'communications') {
    return (
      <group>
        <mesh>
          <sphereGeometry args={[0.28, 20, 20]} />
          <meshStandardMaterial
            ref={coreMatRef}
            color="#22d3ee"
            emissive="#22d3ee"
            emissiveIntensity={0.45}
            metalness={0.35}
            roughness={0.2}
          />
        </mesh>
        <mesh ref={ringRef} rotation={[Math.PI / 3, 0.4, 0]}>
          <torusGeometry args={[0.44, 0.032, 10, 32]} />
          <meshStandardMaterial color="#67e8f9" emissive="#22d3ee" emissiveIntensity={0.6} />
        </mesh>
      </group>
    )
  }

  if (subsystem === 'station') {
    return (
      <mesh rotation={[0, Math.PI / 4, 0]}>
        <boxGeometry args={[0.50, 0.42, 0.50]} />
        <meshStandardMaterial
          ref={coreMatRef}
          color="#22d3ee"
          emissive="#22d3ee"
          emissiveIntensity={0.4}
          metalness={0.4}
          roughness={0.28}
        />
      </mesh>
    )
  }

  if (subsystem === 'signalling') {
    return (
      <mesh>
        <cylinderGeometry args={[0.17, 0.36, 0.72, 4]} />
        <meshStandardMaterial
          ref={coreMatRef}
          color="#22d3ee"
          emissive="#22d3ee"
          emissiveIntensity={0.45}
          metalness={0.5}
          roughness={0.22}
        />
      </mesh>
    )
  }

  // Train Operations command nexus
  return (
    <group>
      <mesh>
        <octahedronGeometry args={[0.44, 0]} />
        <meshStandardMaterial
          ref={coreMatRef}
          color="#22d3ee"
          emissive="#22d3ee"
          emissiveIntensity={0.5}
          metalness={0.55}
          roughness={0.18}
        />
      </mesh>
      <mesh ref={ringRef} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.62, 0.032, 10, 36]} />
        <meshStandardMaterial color="#e0f2fe" emissive="#22d3ee" emissiveIntensity={0.65} />
      </mesh>
    </group>
  )
}

function MetroNodeMesh({
  node,
  nodeIndex,
  reducedMotion,
  clockRef,
}: {
  node: MetroNode
  nodeIndex: number
  reducedMotion: boolean
  clockRef: React.MutableRefObject<AnimClockRef>
}) {
  const haloRef = useRef<THREE.Mesh>(null)
  const haloMatRef = useRef<THREE.MeshBasicMaterial>(null)
  const coreMatRef = useRef<THREE.MeshStandardMaterial>(null)
  const orbitRingRef = useRef<THREE.Mesh>(null)
  const rippleRef = useRef<THREE.Mesh>(null)
  const rippleMatRef = useRef<THREE.MeshBasicMaterial>(null)
  const groupRef = useRef<THREE.Group>(null)

  const targetCoreColor = useRef(new THREE.Color('#22d3ee'))
  const targetHaloColor = useRef(new THREE.Color('#22d3ee'))
  const rippleAgeRef = useRef(2.0) // >=1.0 means idle
  const waveArrivedRef = useRef(false)
  const prevValuesRef = useRef<{ x: number; r: number } | null>(null)

  const exposure = useNexusStore((s) => s.exposureSummary.nodes[node.id])
  const arrivalTime = useNexusStore((s) => s.propagationSchedule.nodeArrival[node.id] ?? 0)
  const replayCounter = useNexusStore((s) => s.replayCounter)
  const selectedNodeId = useNexusStore((s) => s.selectedNodeId)
  const selectedEdgeId = useNexusStore((s) => s.selectedEdgeId)
  const hoveredNodeId = useNexusStore((s) => s.hoveredNodeId)
  const activeConeNodeIds = useNexusStore((s) => s.activeConeNodeIds)
  const propagationLayer = useNexusStore((s) => s.propagationLayer)
  const showLabels = useNexusStore((s) => s.showLabels)
  const visible = useNexusStore((s) => s.visibleLayers[node.layer] !== false)
  const selectNode = useNexusStore((s) => s.selectNode)
  const setHoveredNode = useNexusStore((s) => s.setHoveredNode)

  const localX = exposure?.localScore ?? 0
  const combinedR = exposure?.combinedExposure ?? 0
  const isLayerActive = node.layer <= propagationLayer

  const hasSelection = selectedNodeId !== null || selectedEdgeId !== null
  const isSelected = selectedNodeId === node.id
  const isHovered = hoveredNodeId === node.id
  const inCone = activeConeNodeIds.has(node.id)
  const dimmed = hasSelection && !inCone && !isHovered

  // Reset wave arrival flag whenever user replays or switches scenario
  useEffect(() => {
    waveArrivedRef.current = false
  }, [replayCounter])

  // Trigger a visible expanding shockwave ring when node values change interactively
  useEffect(() => {
    const prev = prevValuesRef.current
    if (prev && (Math.abs(prev.x - localX) >= 0.025 || Math.abs(prev.r - combinedR) >= 0.025)) {
      rippleAgeRef.current = 0
    }
    prevValuesRef.current = { x: localX, r: combinedR }
  }, [localX, combinedR])

  const coreMeta = getRiskMeta(localX)
  const haloMeta = getRiskMeta(isLayerActive ? combinedR : localX)

  useFrame((_, delta) => {
    if (!groupRef.current) return
    const { simTime, wave, entrance } = clockRef.current

    // Staggered vertical entrance + continuous subtle breathing float
    const layerDelay = (node.layer - 1) * 0.14
    const enter = Math.max(0, Math.min(1, (entrance - layerDelay) / 0.44))
    const easedEnter = 1 - Math.pow(1 - enter, 3)
    const bob = reducedMotion
      ? 0
      : Math.sin(simTime * 1.15 + nodeIndex * 0.72) * 0.085
    groupRef.current.position.y = node.position.y - (1 - easedEnter) * 1.5 + bob

    // Smooth scale interaction on hover/select
    const targetScale = (isSelected ? 1.18 : isHovered ? 1.12 : 1.0) * (0.6 + 0.4 * easedEnter)
    groupRef.current.scale.setScalar(
      THREE.MathUtils.lerp(groupRef.current.scale.x, targetScale, Math.min(1, delta * 9)),
    )

    // Rotate comms/ops telemetry rings smoothly
    if (orbitRingRef.current && !reducedMotion) {
      orbitRingRef.current.rotation.z += delta * (0.65 + combinedR * 1.1)
      orbitRingRef.current.rotation.y += delta * 0.25
    }

    // Wave arrival check (strictly deterministic DAG arrival time!)
    const arrived = isLayerActive && wave >= arrivalTime
    if (arrived && !waveArrivedRef.current) {
      waveArrivedRef.current = true
      if (combinedR >= 0.24 || localX >= 0.24) {
        rippleAgeRef.current = 0
      }
    }

    // Smoothly morph inner core color & emissive toward local x_i
    if (coreMatRef.current) {
      targetCoreColor.current.set(dimmed ? '#334155' : coreMeta.color)
      coreMatRef.current.color.lerp(targetCoreColor.current, Math.min(1, delta * 7))
      coreMatRef.current.emissive.lerp(targetCoreColor.current, Math.min(1, delta * 7))
      const targetEmissive = dimmed
        ? 0.06
        : isSelected
          ? 1.05
          : isHovered
            ? 0.9
            : 0.3 + localX * 0.95
      coreMatRef.current.emissiveIntensity = THREE.MathUtils.lerp(
        coreMatRef.current.emissiveIntensity,
        targetEmissive,
        Math.min(1, delta * 7),
      )
    }

    // Smoothly morph outer halo radius, color, and opacity toward R_j (post-arrival)
    const displayR = arrived ? combinedR : localX
    const displayMeta = getRiskMeta(displayR)
    if (haloRef.current && haloMatRef.current) {
      const pulse =
        !reducedMotion && arrived && combinedR >= 0.28
          ? 1 + Math.sin(simTime * (2.0 + combinedR * 2.8) + nodeIndex) * 0.08
          : 1
      const targetHaloScale = (0.68 + displayR * 0.56) * pulse
      haloRef.current.scale.setScalar(
        THREE.MathUtils.lerp(haloRef.current.scale.x, targetHaloScale, Math.min(1, delta * 6)),
      )

      targetHaloColor.current.set(displayMeta.color)
      haloMatRef.current.color.lerp(targetHaloColor.current, Math.min(1, delta * 6))

      const targetOpacity = dimmed
        ? 0.05
        : isSelected
          ? 0.38
          : arrived
            ? 0.14 + displayR * 0.30
            : 0.08
      haloMatRef.current.opacity = THREE.MathUtils.lerp(
        haloMatRef.current.opacity,
        targetOpacity,
        Math.min(1, delta * 6),
      )
    }

    // Expanding shockwave ripple ring on arrival or slider change
    if (rippleRef.current && rippleMatRef.current) {
      if (rippleAgeRef.current < 1.15 && !reducedMotion) {
        rippleAgeRef.current += delta * 1.15
        const p = Math.min(1, rippleAgeRef.current)
        rippleRef.current.visible = true
        rippleRef.current.scale.setScalar(0.55 + p * 1.75)
        rippleMatRef.current.opacity = (1 - p) * 0.8
        rippleMatRef.current.color.set(displayMeta.color)
      } else {
        rippleRef.current.visible = false
      }
    }
  })

  if (!visible) return null

  return (
    <group
      ref={groupRef}
      position={[node.position.x, node.position.y, node.position.z]}
      onClick={(e) => {
        e.stopPropagation()
        selectNode(node.id, true)
      }}
      onPointerOver={(e) => {
        e.stopPropagation()
        setHoveredNode(node.id)
        document.body.style.cursor = 'pointer'
      }}
      onPointerOut={(e) => {
        e.stopPropagation()
        setHoveredNode(null)
        document.body.style.cursor = 'auto'
      }}
    >
      <DistinctSubsystemCore
        subsystem={node.subsystem}
        coreMatRef={coreMatRef}
        ringRef={orbitRingRef}
      />

      {/* Outer translucent risk halo: calculated exposure R_j */}
      <mesh ref={haloRef}>
        <sphereGeometry args={[0.78, 22, 22]} />
        <meshBasicMaterial
          ref={haloMatRef}
          color={haloMeta.color}
          transparent
          opacity={0.14}
          depthWrite={false}
        />
      </mesh>

      {/* Expanding wave-arrival / value-change shockwave ring */}
      <mesh ref={rippleRef} rotation={[Math.PI / 2, 0, 0]} visible={false}>
        <ringGeometry args={[0.62, 0.74, 36]} />
        <meshBasicMaterial
          ref={rippleMatRef}
          color={haloMeta.color}
          transparent
          opacity={0}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>

      {/* Selection ring */}
      {isSelected && (
        <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, -0.34, 0]}>
          <ringGeometry args={[0.76, 0.87, 36]} />
          <meshBasicMaterial color="#22d3ee" side={THREE.DoubleSide} />
        </mesh>
      )}

      {(showLabels || isHovered || isSelected) && !dimmed && (
        <Html
          position={isHovered ? [0.75, 1.15, 0] : [0, 0.86, 0]}
          center
          zIndexRange={isHovered ? [100, 0] : isSelected ? [40, 0] : [20, 0]}
          style={{ pointerEvents: 'none', userSelect: 'none' }}
        >
          {isHovered ? (
            <div className="scene-tooltip">
              <div className="scene-tooltip-head">
                <span className="mono">{node.id}</span>
                <span className="scene-tooltip-tag" style={{ color: haloMeta.color }}>
                  {haloMeta.shortTag}
                </span>
              </div>
              <div className="scene-tooltip-name">{node.label}</div>
              <div className="scene-tooltip-metrics mono">
                <span>x={localX.toFixed(2)}</span>
                <span>R={combinedR.toFixed(2)}</span>
                {exposure && exposure.rankShift > 0 && (
                  <span style={{ color: '#fbbf24' }}>+{exposure.rankShift}↑</span>
                )}
              </div>
            </div>
          ) : (
            <div
              className="scene-node-label mono"
              data-selected={isSelected}
            >
              <span>{node.id}</span>
              {isSelected && (
                <span style={{ marginLeft: '0.32rem', color: haloMeta.color }}>
                  {combinedR.toFixed(2)}
                </span>
              )}
            </div>
          )}
        </Html>
      )}
    </group>
  )
}

function getTierVisuals(tier: ConnectionTier): {
  color: string
  pulseColor: string
  packetCount: number
  baseSpeed: number
} {
  if (tier === 'propagated') {
    return {
      color: '#f97316',
      pulseColor: '#fdba74',
      packetCount: 3,
      baseSpeed: 0.56,
    }
  }
  if (tier === 'affected') {
    return {
      color: '#f59e0b',
      pulseColor: '#67e8f9',
      packetCount: 2,
      baseSpeed: 0.36,
    }
  }
  return {
    color: '#2563eb',
    pulseColor: '#22d3ee',
    packetCount: 1,
    baseSpeed: 0.2,
  }
}

function WeightedEdgeTube({
  edge,
  sourceNode,
  targetNode,
  reducedMotion,
  clockRef,
}: {
  edge: DependencyEdge
  sourceNode: MetroNode
  targetNode: MetroNode
  reducedMotion: boolean
  clockRef: React.MutableRefObject<AnimClockRef>
}) {
  const tubeMatRef = useRef<THREE.MeshStandardMaterial>(null)
  const waveHeadRef = useRef<THREE.Mesh>(null)
  const packetRefs = useRef<Array<THREE.Mesh | null>>([])
  const phaseOffset = useRef(((edge.id.charCodeAt(edge.id.length - 1) * 17) % 100) / 100)

  const tier = useNexusStore((s) => s.propagationSchedule.edgeTier[edge.id] ?? 'normal')
  const flow = useNexusStore((s) => s.propagationSchedule.edgeFlow[edge.id] ?? 0)
  const windowRange = useNexusStore((s) => s.propagationSchedule.edgeWindow[edge.id])
  const selectedNodeId = useNexusStore((s) => s.selectedNodeId)
  const selectedEdgeId = useNexusStore((s) => s.selectedEdgeId)
  const hoveredEdgeId = useNexusStore((s) => s.hoveredEdgeId)
  const activeConeEdgeIds = useNexusStore((s) => s.activeConeEdgeIds)
  const propagationLayer = useNexusStore((s) => s.propagationLayer)
  const visibleLayers = useNexusStore((s) => s.visibleLayers)
  const selectEdge = useNexusStore((s) => s.selectEdge)
  const setHoveredEdge = useNexusStore((s) => s.setHoveredEdge)

  const curve = useMemo(
    () => createEdgeCurve(sourceNode, targetNode, edge),
    [sourceNode, targetNode, edge],
  )

  const radius = 0.017 + edge.weight * 0.036
  const tubeGeo = useMemo(() => new THREE.TubeGeometry(curve, 28, radius, 8, false), [curve, radius])

  useEffect(() => () => tubeGeo.dispose(), [tubeGeo])

  const tierVisuals = getTierVisuals(tier)
  const hasSelection = selectedNodeId !== null || selectedEdgeId !== null
  const isSelected = selectedEdgeId === edge.id
  const isHovered = hoveredEdgeId === edge.id
  const inCone = activeConeEdgeIds.has(edge.id)
  const isLayerActive =
    sourceNode.layer <= propagationLayer && targetNode.layer <= propagationLayer
  const visible =
    visibleLayers[sourceNode.layer] !== false && visibleLayers[targetNode.layer] !== false

  const activeColor = isSelected
    ? '#22d3ee'
    : tier === 'propagated'
      ? '#f97316'
      : tier === 'affected'
        ? '#f59e0b'
        : inCone
          ? '#38bdf8'
          : '#2563eb'

  useFrame((_, delta) => {
    if (!visible) return
    const { wave, simTime } = clockRef.current
    const start = windowRange?.start ?? 0
    const end = windowRange?.end ?? 1
    const edgeSpan = Math.max(0.01, end - start)
    const waveLocal = Math.max(0, Math.min(1, (wave - start) / edgeSpan))
    const edgeReached = wave >= start
    const edgeComplete = wave >= end

    // Smoothly tint & brighten edge conduit based on propagation arrival + tier
    if (tubeMatRef.current) {
      const targetColor = new THREE.Color(
        !isLayerActive || !edgeReached ? '#1e3a5f' : activeColor,
      )
      tubeMatRef.current.color.lerp(targetColor, Math.min(1, delta * 8))
      tubeMatRef.current.emissive.lerp(targetColor, Math.min(1, delta * 8))

      const targetOpacity = !isLayerActive
        ? 0.06
        : hasSelection && !inCone && !isHovered
          ? tier === 'propagated'
            ? 0.18
            : 0.08
          : isSelected || isHovered
            ? 0.96
            : !edgeReached
              ? 0.12
              : tier === 'propagated'
                ? 0.82
                : tier === 'affected'
                  ? 0.62
                  : 0.28

      tubeMatRef.current.opacity = THREE.MathUtils.lerp(
        tubeMatRef.current.opacity,
        targetOpacity,
        Math.min(1, delta * 7),
      )

      const targetEmissive =
        !isLayerActive || !edgeReached
          ? 0.05
          : isSelected || isHovered
            ? 1.1
            : tier === 'propagated'
              ? 0.78 + Math.sin(simTime * 4 + phaseOffset.current * 10) * 0.18
              : tier === 'affected'
                ? 0.42
                : 0.15
      tubeMatRef.current.emissiveIntensity = THREE.MathUtils.lerp(
        tubeMatRef.current.emissiveIntensity,
        targetEmissive,
        Math.min(1, delta * 7),
      )
    }

    // Active wave-front comet racing strictly source -> target during scenario propagation
    if (waveHeadRef.current) {
      const showHead =
        !reducedMotion &&
        isLayerActive &&
        waveLocal > 0 &&
        waveLocal < 1 &&
        tier !== 'normal'
      waveHeadRef.current.visible = showHead
      if (showHead) {
        const pt = curve.getPointAt(waveLocal)
        waveHeadRef.current.position.copy(pt)
        const s = 0.95 + Math.sin(waveLocal * Math.PI) * 0.55
        waveHeadRef.current.scale.setScalar(s)
      }
    }

    // Continuous multi-packet glowing pulses travelling strictly along source -> target
    const showPackets =
      !reducedMotion &&
      isLayerActive &&
      edgeComplete &&
      (!hasSelection || inCone || tier === 'propagated')

    for (let idx = 0; idx < 3; idx++) {
      const mesh = packetRefs.current[idx]
      if (!mesh) continue
      const activeIdx = idx < tierVisuals.packetCount && showPackets
      mesh.visible = activeIdx
      if (activeIdx) {
        const speed = tierVisuals.baseSpeed + flow * 0.55
        const u = (simTime * speed + phaseOffset.current + idx / tierVisuals.packetCount) % 1
        mesh.position.copy(curve.getPointAt(u))
      }
    }
  })

  if (!visible) return null

  return (
    <group>
      <mesh
        geometry={tubeGeo}
        onClick={(e) => {
          e.stopPropagation()
          selectEdge(edge.id)
        }}
        onPointerOver={(e) => {
          e.stopPropagation()
          setHoveredEdge(edge.id)
          document.body.style.cursor = 'pointer'
        }}
        onPointerOut={(e) => {
          e.stopPropagation()
          setHoveredEdge(null)
          document.body.style.cursor = 'auto'
        }}
      >
        <meshStandardMaterial
          ref={tubeMatRef}
          color={activeColor}
          emissive={activeColor}
          emissiveIntensity={0.25}
          transparent
          opacity={0.2}
          roughness={0.32}
          metalness={0.2}
        />
      </mesh>

      {/* Leading wave-front sphere for dependency-order replay */}
      <mesh ref={waveHeadRef} visible={false}>
        <sphereGeometry args={[0.14 + flow * 0.08, 12, 12]} />
        <meshBasicMaterial color={tier === 'propagated' ? '#fed7aa' : '#a5f3fc'} />
      </mesh>

      {/* Continuous glowing pulse train (up to 3 staggered packets per edge) */}
      {[0, 1, 2].map((idx) => (
        <mesh
          key={idx}
          visible={false}
          ref={(el) => {
            packetRefs.current[idx] = el
          }}
        >
          <sphereGeometry args={[tier === 'propagated' ? 0.095 : tier === 'affected' ? 0.075 : 0.052, 10, 10]} />
          <meshBasicMaterial color={tierVisuals.pulseColor} />
        </mesh>
      ))}
    </group>
  )
}

function KineticNetworkGroup({
  reducedMotion,
  clockRef,
}: {
  reducedMotion: boolean
  clockRef: React.MutableRefObject<AnimClockRef>
}) {
  const groupRef = useRef<THREE.Group>(null)
  const graph = useNexusStore((s) => s.graph)
  const visibleLayers = useNexusStore((s) => s.visibleLayers)
  const propagationLayer = useNexusStore((s) => s.propagationLayer)
  const showLabels = useNexusStore((s) => s.showLabels)
  const propagationPlaying = useNexusStore((s) => s.propagationPlaying)
  const animationSpeed = useNexusStore((s) => s.animationSpeed)
  const replayCounter = useNexusStore((s) => s.replayCounter)

  const nodeMap = useMemo(() => new Map(graph.nodes.map((n) => [n.id, n])), [graph.nodes])

  // Restart deterministic wave clock whenever Replay / preset / mode changes
  useEffect(() => {
    clockRef.current.wave = reducedMotion ? 1.0 : 0.0
  }, [replayCounter, reducedMotion, clockRef])

  useFrame((_, rawDelta) => {
    const delta = Math.min(0.05, rawDelta)
    if (reducedMotion) {
      clockRef.current.entrance = 1
      clockRef.current.wave = 1
      return
    }

    if (clockRef.current.entrance < 1) {
      clockRef.current.entrance = Math.min(1, clockRef.current.entrance + delta / ENTRANCE_DURATION_SEC)
    }

    if (propagationPlaying) {
      clockRef.current.simTime += delta * animationSpeed
      if (clockRef.current.wave < 1) {
        clockRef.current.wave = Math.min(
          1,
          clockRef.current.wave + (delta * animationSpeed) / WAVE_DURATION_SEC,
        )
      }
    }

    // Subtle living harmonic drift & rotation so network feels alive yet stays effortlessly clickable
    if (groupRef.current) {
      const t = clockRef.current.simTime
      groupRef.current.rotation.y = Math.sin(t * 0.24) * 0.14
      groupRef.current.position.y = Math.sin(t * 0.48) * 0.12
    }
  })

  return (
    <group ref={groupRef}>
      {LAYER_ORDER.map(({ layer, key }) => (
        <LayerPlate
          key={key}
          layer={layer}
          subsystemKey={key}
          active={layer <= propagationLayer}
          visible={visibleLayers[layer] !== false}
          showLabels={showLabels}
          clockRef={clockRef}
        />
      ))}

      {graph.edges.map((edge) => {
        const src = nodeMap.get(edge.source)
        const dst = nodeMap.get(edge.target)
        if (!src || !dst) return null
        return (
          <WeightedEdgeTube
            key={edge.id}
            edge={edge}
            sourceNode={src}
            targetNode={dst}
            reducedMotion={reducedMotion}
            clockRef={clockRef}
          />
        )
      })}

      {graph.nodes.map((node, index) => (
        <MetroNodeMesh
          key={node.id}
          node={node}
          nodeIndex={index}
          reducedMotion={reducedMotion}
          clockRef={clockRef}
        />
      ))}
    </group>
  )
}

function CameraRig({ reducedMotion }: { reducedMotion: boolean }) {
  const controlsRef = useRef<OrbitControlsImpl>(null)
  const { camera } = useThree()
  const graph = useNexusStore((s) => s.graph)
  const cameraFocus = useNexusStore((s) => s.cameraFocus)
  const animatingRef = useRef(false)
  const goalPos = useRef(new THREE.Vector3(...CAMERA_PRESETS.isometric.position))
  const goalTarget = useRef(new THREE.Vector3(...CAMERA_PRESETS.isometric.target))

  useEffect(() => {
    if (cameraFocus.kind === 'node' && cameraFocus.nodeId) {
      const node = graph.nodes.find((n) => n.id === cameraFocus.nodeId)
      if (!node) return
      const focus = computeNodeFocusCamera(node)
      goalPos.current.copy(focus.position)
      goalTarget.current.copy(focus.target)
    } else if (cameraFocus.kind === 'layer' && cameraFocus.layer) {
      const meta = Object.values(SUBSYSTEM_META).find((m) => m.layer === cameraFocus.layer)
      if (!meta) return
      const focus = computeLayerFocusCamera(meta.y)
      goalPos.current.copy(focus.position)
      goalTarget.current.copy(focus.target)
    } else {
      const preset = CAMERA_PRESETS[cameraFocus.preset ?? 'isometric']
      goalPos.current.set(...preset.position)
      goalTarget.current.set(...preset.target)
    }

    if (reducedMotion) {
      camera.position.copy(goalPos.current)
      controlsRef.current?.target.copy(goalTarget.current)
      controlsRef.current?.update()
      animatingRef.current = false
    } else {
      animatingRef.current = true
    }
  }, [cameraFocus, graph.nodes, camera, reducedMotion])

  useFrame((_, delta) => {
    if (!animatingRef.current || !controlsRef.current) return
    const alpha = Math.min(1, delta * 3.8)
    camera.position.lerp(goalPos.current, alpha)
    controlsRef.current.target.lerp(goalTarget.current, alpha)
    controlsRef.current.update()
    if (
      camera.position.distanceTo(goalPos.current) < 0.05 &&
      controlsRef.current.target.distanceTo(goalTarget.current) < 0.04
    ) {
      animatingRef.current = false
    }
  })

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.07}
      minDistance={5.5}
      maxDistance={28}
      maxPolarAngle={Math.PI * 0.49}
      onStart={() => {
        animatingRef.current = false
      }}
    />
  )
}

interface MetroSceneProps {
  onContextLost: () => void
}

export function MetroScene({ onContextLost }: MetroSceneProps) {
  const selectNode = useNexusStore((s) => s.selectNode)
  const showParticles = useNexusStore((s) => s.showParticles)
  const animationSpeed = useNexusStore((s) => s.animationSpeed)
  const propagationPlaying = useNexusStore((s) => s.propagationPlaying)
  const reduceMotionUser = useNexusStore((s) => s.reduceMotionUser)
  const [isMobileGpu, setIsMobileGpu] = useState(false)
  const systemReduced = useMemo(() => prefersReducedMotion(), [])
  const reducedMotion = systemReduced || reduceMotionUser
  const mountedRef = useRef(true)
  const canvasCleanupRef = useRef<(() => void) | null>(null)
  const clockRef = useRef<AnimClockRef>({
    wave: reducedMotion ? 1 : 0,
    entrance: reducedMotion ? 1 : 0,
    simTime: 0,
  })

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      canvasCleanupRef.current?.()
      canvasCleanupRef.current = null
    }
  }, [])

  useEffect(() => {
    const check = () => setIsMobileGpu(window.innerWidth < 860)
    check()
    window.addEventListener('resize', check)
    return () => window.removeEventListener('resize', check)
  }, [])

  return (
    <Canvas
      dpr={isMobileGpu ? [1, 1.4] : [1, 2]}
      camera={{ position: CAMERA_PRESETS.isometric.position, fov: 44, near: 0.1, far: 100 }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
      onPointerMissed={() => selectNode(null)}
      onCreated={({ gl }) => {
        const canvas = gl.domElement
        const handleLost = (e: Event) => {
          e.preventDefault()
          if (mountedRef.current) {
            onContextLost()
          }
        }
        canvas.addEventListener('webglcontextlost', handleLost, false)
        canvasCleanupRef.current = () => {
          canvas.removeEventListener('webglcontextlost', handleLost, false)
        }
      }}
      role="img"
      aria-label="Interactive animated 3D five-layer synthetic metro dependency network SYNTH-METRO-16"
    >
      <color attach="background" args={['#050814']} />
      <fogExp2 attach="fog" args={['#050814', 0.02]} />

      <ambientLight intensity={0.5} />
      <hemisphereLight args={['#93c5fd', '#0b1224', 0.58]} />
      <directionalLight position={[10, 16, 12]} intensity={1.2} color="#dbeafe" />
      <directionalLight position={[-12, 6, -8]} intensity={0.5} color="#22d3ee" />

      <AbstractCorridorFloor clockRef={clockRef} />
      <AmbientDataParticles
        enabled={showParticles && !reducedMotion && propagationPlaying}
        speed={animationSpeed}
        count={isMobileGpu ? 60 : 140}
      />
      <KineticNetworkGroup reducedMotion={reducedMotion} clockRef={clockRef} />
      <CameraRig reducedMotion={reducedMotion} />

      {!isMobileGpu && !reducedMotion && (
        <EffectComposer multisampling={0}>
          <Bloom mipmapBlur luminanceThreshold={0.85} intensity={0.42} />
        </EffectComposer>
      )}
    </Canvas>
  )
}
