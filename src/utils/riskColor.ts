export type RiskTier = 'nominal' | 'moderate' | 'elevated' | 'critical'

export interface RiskMeta {
  tier: RiskTier
  label: string
  shortTag: string
  color: string
  softBg: string
}

/**
 * Map a normalised risk/condition score in [0, 1] to visual risk tokens.
 * Always paired with short text tags & numeric values for colorblind safety.
 */
export function getRiskMeta(score: number): RiskMeta {
  if (score >= 0.78) {
    return {
      tier: 'critical',
      label: 'Critical (Modelled)',
      shortTag: 'CRIT',
      color: '#ef4444',
      softBg: 'rgba(239, 68, 68, 0.16)',
    }
  }
  if (score >= 0.55) {
    return {
      tier: 'elevated',
      label: 'Elevated',
      shortTag: 'HIGH',
      color: '#f97316',
      softBg: 'rgba(249, 115, 22, 0.16)',
    }
  }
  if (score >= 0.25) {
    return {
      tier: 'moderate',
      label: 'Moderate',
      shortTag: 'MOD',
      color: '#f59e0b',
      softBg: 'rgba(245, 158, 11, 0.16)',
    }
  }
  return {
    tier: 'nominal',
    label: 'Nominal',
    shortTag: 'LOW',
    color: '#22d3ee',
    softBg: 'rgba(34, 211, 238, 0.14)',
  }
}

export function isWebGLAvailable(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false
  try {
    const canvas = document.createElement('canvas')
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl')
    return Boolean(gl)
  } catch {
    return false
  }
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}
