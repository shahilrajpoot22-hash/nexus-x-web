import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import type { CinematicState } from './types'

interface FuturisticMetroTrainProps {
  stateRef: React.MutableRefObject<CinematicState>
}

const CAR_OFFSETS = [0, -10.9, -21.8] // 3 articulated futuristic metro cars
const CAR_LENGTH = 10.2
const CAR_WIDTH = 2.68
const CAR_HEIGHT = 2.75

/** Custom soft-falloff GLSL volumetric headlight beam shader */
function createBeamMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color('#22d3ee') },
      uOpacity: { value: 0.42 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        float lengthFade = pow(1.0 - vUv.y, 1.85);
        float edgeFade = pow(abs(dot(vNormal, vViewDir)), 1.4);
        float alpha = lengthFade * edgeFade * uOpacity;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  })
}

export function FuturisticMetroTrain({ stateRef }: FuturisticMetroTrainProps) {
  const trainRef = useRef<THREE.Group>(null)
  const wheelRefs = useRef<Array<THREE.Mesh | null>>([])
  const hullMatRef = useRef<THREE.MeshStandardMaterial>(null)
  const stripeMatRef = useRef<THREE.MeshBasicMaterial>(null)
  const windowGlowMatRef = useRef<THREE.MeshBasicMaterial>(null)
  const wireframeMatRef = useRef<THREE.MeshBasicMaterial>(null)
  const headLightRef = useRef<THREE.PointLight>(null)

  const beamMat = useMemo(() => createBeamMaterial(), [])
  useEffect(() => () => beamMat.dispose(), [beamMat])

  useFrame((_, rawDelta) => {
    const delta = Math.min(0.05, rawDelta)
    const st = stateRef.current
    if (!trainRef.current) return

    const visible = st.trainOpacity > 0.015
    trainRef.current.visible = visible
    if (!visible) return

    trainRef.current.position.z = st.trainZ

    // Spin wheels proportionally to linear speed: omega = v / r
    const angularDelta = (st.trainSpeed * delta) / 0.36
    for (let i = 0; i < wheelRefs.current.length; i++) {
      const w = wheelRefs.current[i]
      if (w) w.rotation.x += angularDelta
    }

    const solidOp = Math.max(0, st.trainOpacity * (1 - st.trainWireframe * 0.88))
    if (hullMatRef.current) {
      hullMatRef.current.opacity = solidOp
    }
    if (stripeMatRef.current) {
      stripeMatRef.current.opacity = st.trainOpacity
    }
    if (windowGlowMatRef.current) {
      windowGlowMatRef.current.opacity = st.trainOpacity * (1 - st.trainWireframe * 0.65)
    }
    if (wireframeMatRef.current) {
      wireframeMatRef.current.opacity = Math.min(0.88, st.trainWireframe * st.trainOpacity * 1.1)
    }

    beamMat.uniforms.uOpacity.value = 0.42 * st.trainOpacity * (1 - st.trainWireframe * 0.85)
    if (headLightRef.current) {
      headLightRef.current.intensity = 18 * st.trainOpacity * (1 - st.trainWireframe * 0.7)
    }
  })

  return (
    <group ref={trainRef} position={[0, 0.34, -62]}>
      {/* Dynamic headlight illuminating passing tunnel ribs */}
      <pointLight
        ref={headLightRef}
        position={[0, 1.5, 6.2]}
        color="#22d3ee"
        intensity={18}
        distance={26}
        decay={2}
      />

      {/* Twin soft volumetric headlight cones slicing forward through tunnel fog */}
      {[-0.76, 0.76].map((hx) => (
        <mesh
          key={hx}
          position={[hx, 0.92, 13.8]}
          rotation={[-Math.PI / 2, 0, 0]}
          material={beamMat}
        >
          <coneGeometry args={[2.1, 16.5, 22, 1, true]} />
        </mesh>
      ))}

      {CAR_OFFSETS.map((cz, carIdx) => {
        const isLead = carIdx === 0
        const wheelZPositions = [cz + 3.1, cz + 1.8, cz - 1.8, cz - 3.1]
        return (
          <group key={cz}>
            {/* Main metallic metro car body */}
            <mesh position={[0, CAR_HEIGHT / 2 + 0.14, cz]}>
              <boxGeometry args={[CAR_WIDTH, CAR_HEIGHT, CAR_LENGTH]} />
              <meshStandardMaterial
                ref={isLead ? hullMatRef : undefined}
                color="#0c1730"
                metalness={0.82}
                roughness={0.22}
                transparent
                opacity={1}
              />
            </mesh>

            {/* Holographic cyan wireframe overlay emerging during Scene 3 transform */}
            <mesh position={[0, CAR_HEIGHT / 2 + 0.14, cz]}>
              <boxGeometry args={[CAR_WIDTH + 0.04, CAR_HEIGHT + 0.04, CAR_LENGTH + 0.04]} />
              <meshBasicMaterial
                ref={isLead ? wireframeMatRef : undefined}
                color="#22d3ee"
                wireframe
                transparent
                opacity={0}
              />
            </mesh>

            {/* Sculpted roof fairing & HVAC pods */}
            <mesh position={[0, CAR_HEIGHT + 0.25, cz]}>
              <boxGeometry args={[2.18, 0.26, CAR_LENGTH - 0.8]} />
              <meshStandardMaterial color="#16284d" metalness={0.75} roughness={0.28} transparent opacity={0.95} />
            </mesh>

            {/* Glowing electric cyan waist stripe along both flanks */}
            {[-CAR_WIDTH / 2 - 0.02, CAR_WIDTH / 2 + 0.02].map((sx) => (
              <mesh key={sx} position={[sx, 1.02, cz]}>
                <boxGeometry args={[0.04, 0.13, CAR_LENGTH - 0.1]} />
                <meshBasicMaterial
                  ref={isLead && sx > 0 ? stripeMatRef : undefined}
                  color="#22d3ee"
                  transparent
                />
              </mesh>
            ))}

            {/* Illuminated panoramic passenger windows (both sides) */}
            {[-3.4, -1.7, 0, 1.7, 3.4].map((wz) => (
              <group key={wz}>
                {[-CAR_WIDTH / 2 - 0.015, CAR_WIDTH / 2 + 0.015].map((wx) => (
                  <mesh key={wx} position={[wx, 1.82, cz + wz]}>
                    <boxGeometry args={[0.03, 0.82, 1.28]} />
                    <meshBasicMaterial
                      ref={isLead && wz === 0 && wx > 0 ? windowGlowMatRef : undefined}
                      color="#38bdf8"
                      transparent
                      opacity={0.75}
                    />
                  </mesh>
                ))}
              </group>
            ))}

            {/* Articulated dark bellows connector between cars */}
            {carIdx < CAR_OFFSETS.length - 1 && (
              <mesh position={[0, CAR_HEIGHT / 2 + 0.12, cz - CAR_LENGTH / 2 - 0.35]}>
                <boxGeometry args={[2.25, 2.38, 0.72]} />
                <meshStandardMaterial color="#050814" roughness={0.9} metalness={0.15} />
              </mesh>
            )}

            {/* Rotating wheelsets / bogies */}
            {wheelZPositions.map((wz, wIdx) => (
              <group key={wz}>
                {[-0.78, 0.78].map((wx, sideIdx) => {
                  const refSlot = carIdx * 8 + wIdx * 2 + sideIdx
                  return (
                    <mesh
                      key={wx}
                      ref={(el) => {
                        wheelRefs.current[refSlot] = el
                      }}
                      position={[wx, 0.05, wz]}
                      rotation={[0, 0, Math.PI / 2]}
                    >
                      <cylinderGeometry args={[0.36, 0.36, 0.16, 16]} />
                      <meshStandardMaterial color="#475569" metalness={0.92} roughness={0.25} />
                    </mesh>
                  )
                })}
              </group>
            ))}
          </group>
        )
      })}

      {/* Sculpted aerodynamic lead nose cone */}
      <group position={[0, 1.48, 5.1]}>
        <mesh rotation={[0.42, 0, 0]} position={[0, -0.1, 0.78]}>
          <boxGeometry args={[2.6, 2.2, 2.0]} />
          <meshStandardMaterial color="#0f2042" metalness={0.86} roughness={0.18} />
        </mesh>
        {/* Glowing curved cyan windshield visor */}
        <mesh position={[0, 0.45, 1.38]} rotation={[0.42, 0, 0]}>
          <boxGeometry args={[2.32, 0.96, 0.12]} />
          <meshBasicMaterial color="#0ea5e9" transparent opacity={0.85} />
        </mesh>
        {/* Twin high-beam LED headlight lenses */}
        {[-0.76, 0.76].map((hx) => (
          <mesh key={hx} position={[hx, -0.45, 1.66]}>
            <sphereGeometry args={[0.17, 14, 14]} />
            <meshBasicMaterial color="#e0f2fe" />
          </mesh>
        ))}
        {/* Sleek nose LED chevron bar */}
        <mesh position={[0, -0.68, 1.72]}>
          <boxGeometry args={[1.9, 0.07, 0.08]} />
          <meshBasicMaterial color="#22d3ee" />
        </mesh>
      </group>
    </group>
  )
}
