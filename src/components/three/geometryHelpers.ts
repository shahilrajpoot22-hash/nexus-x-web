import * as THREE from 'three'
import type { DependencyEdge, MetroNode } from '../../types/graph'
import type { CameraPreset } from '../../store/useNexusStore'

export const CAMERA_PRESETS: Record<
  CameraPreset,
  { position: [number, number, number]; target: [number, number, number] }
> = {
  isometric: { position: [15.4, 6.2, 17.6], target: [-0.8, -0.15, 0] },
  top: { position: [0.0, 21.5, 3.6], target: [0, 0, 0] },
  side: { position: [19.5, 0.2, 0.0], target: [-0.4, 0, 0] },
  reset: { position: [15.4, 6.2, 17.6], target: [-0.8, -0.15, 0] },
}

export function computeNodeFocusCamera(node: MetroNode): {
  position: THREE.Vector3
  target: THREE.Vector3
} {
  const target = new THREE.Vector3(node.position.x * 0.65, node.position.y * 0.65, node.position.z * 0.5)
  const offsetX = node.position.x >= 0 ? 7.8 : -7.2
  const position = new THREE.Vector3(
    target.x + offsetX,
    target.y + 3.8,
    target.z + 11.4,
  )
  return { position, target }
}

export function computeLayerFocusCamera(layerY: number): {
  position: THREE.Vector3
  target: THREE.Vector3
} {
  return {
    position: new THREE.Vector3(12.8, layerY + 4.4, 14.8),
    target: new THREE.Vector3(-0.2, layerY * 0.72, 0),
  }
}

/**
 * Deterministic cubic Bézier curve connecting source i -> target j across layers.
 * Gently bows outward in Z based on edge id hash so parallel edges separate cleanly.
 */
export function createEdgeCurve(source: MetroNode, target: MetroNode, edge: DependencyEdge): THREE.CubicBezierCurve3 {
  const start = new THREE.Vector3(source.position.x, source.position.y, source.position.z)
  const end = new THREE.Vector3(target.position.x, target.position.y, target.position.z)
  const dy = end.y - start.y
  const dx = end.x - start.x

  let hash = 0
  for (let i = 0; i < edge.id.length; i++) {
    hash = (hash * 31 + edge.id.charCodeAt(i)) | 0
  }
  const bow = ((hash % 7) - 3) * 0.22

  if (Math.abs(dy) < 0.7) {
    const midY = Math.max(start.y, end.y) + 0.85
    const midZ = (start.z + end.z) / 2 + bow * 1.4
    const c1 = new THREE.Vector3(start.x + dx * 0.3, midY, midZ)
    const c2 = new THREE.Vector3(end.x - dx * 0.3, midY, midZ)
    return new THREE.CubicBezierCurve3(start, c1, c2, end)
  }

  const c1 = new THREE.Vector3(
    start.x + dx * 0.14,
    start.y + dy * 0.42,
    start.z + bow + (end.z - start.z) * 0.2,
  )
  const c2 = new THREE.Vector3(
    end.x - dx * 0.14,
    end.y - dy * 0.42,
    end.z + bow - (end.z - start.z) * 0.2,
  )

  return new THREE.CubicBezierCurve3(start, c1, c2, end)
}
