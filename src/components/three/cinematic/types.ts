export interface CinematicState {
  /** 0 = pitch dark, 1 = tunnel lights fully illuminated */
  tunnelLight: number
  /** 1 = solid underground tunnel visible, 0 = dissolved into digital void */
  tunnelOpacity: number
  /** World Z position of the lead nose of the metro train */
  trainZ: number
  /** Train forward velocity (drives wheel rotation & light streak motion) */
  trainSpeed: number
  /** 0 = solid metallic train body, 1 = electric cyan wireframe hologram */
  trainWireframe: number
  /** 1 = train fully present, 0 = completely transformed into digital twin */
  trainOpacity: number
  /** 0 = collapsed inside train spine, 1 = full 5-layer digital twin network */
  morphProgress: number
  /** 0 = dependency conduits dark, 1 = conduits glowing & pulsing */
  edgeReveal: number
  /** Slow continuous orbital offset once revealed */
  networkOrbit: number
  /** 0 = hidden, 1 = full NEXUS-X title & CTAs visible */
  titleReveal: number
  /** Cinematic camera position */
  camX: number
  camY: number
  camZ: number
  /** Cinematic camera look-at target */
  targetX: number
  targetY: number
  targetZ: number
  /** Subtle Dutch roll in radians during Scene 2 fly-through */
  camRoll: number
  /** Normalized page scroll (0..1 within hero band) */
  scrollProgress: number
}

export type CinematicAct = 1 | 2 | 3 | 4

export function createInitialCinematicState(): CinematicState {
  return {
    tunnelLight: 0.02,
    tunnelOpacity: 1,
    trainZ: -62,
    trainSpeed: 22,
    trainWireframe: 0,
    trainOpacity: 1,
    morphProgress: 0,
    edgeReveal: 0,
    networkOrbit: 0,
    titleReveal: 0,
    camX: 0.25,
    camY: 1.5,
    camZ: 15.5,
    targetX: 0,
    targetY: 1.15,
    targetZ: -26,
    camRoll: 0,
    scrollProgress: 0,
  }
}

export const ACT_TIMESTAMPS: Array<{ act: CinematicAct; label: string; time: number }> = [
  { act: 1, label: '01 Tunnel', time: 0.0 },
  { act: 2, label: '02 Metro', time: 3.4 },
  { act: 3, label: '03 Transform', time: 7.4 },
  { act: 4, label: '04 NEXUS-X', time: 11.4 },
]

export const TOTAL_DURATION_SEC = 13.8
