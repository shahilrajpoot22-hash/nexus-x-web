import type { NodeStateDistribution } from '../../types/graph'

/**
 * Clamp a numeric value strictly to [min, max], returning fallback if non-finite.
 */
export function clamp(value: number, min: number, max: number, fallback = min): number {
  if (!Number.isFinite(value)) return fallback
  if (value < min) return min
  if (value > max) return max
  return value
}

/**
 * Clamp a score or probability strictly to [0, 1].
 */
export function clampUnit(value: number, fallback = 0): number {
  return clamp(value, 0, 1, fallback)
}

/**
 * Normalize a discrete state distribution so all entries are non-negative and sum to 1.
 */
export function normalizeDistribution(dist: NodeStateDistribution): NodeStateDistribution {
  const normal = Number.isFinite(dist.normal) && dist.normal > 0 ? dist.normal : 0
  const degraded = Number.isFinite(dist.degraded) && dist.degraded > 0 ? dist.degraded : 0
  const failed = Number.isFinite(dist.failed) && dist.failed > 0 ? dist.failed : 0
  const sum = normal + degraded + failed

  if (sum <= 0) {
    return { normal: 1, degraded: 0, failed: 0 }
  }

  return {
    normal: normal / sum,
    degraded: degraded / sum,
    failed: failed / sum,
  }
}

/**
 * Deterministic 32-bit seeded PRNG (Mulberry32) for reproducible Monte Carlo runs.
 * Returns uniform floats in [0, 1).
 */
export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Sample uniformly in [min, max] using the provided RNG.
 */
export function sampleRange(rng: () => number, min: number, max: number): number {
  const lo = Math.min(min, max)
  const hi = Math.max(min, max)
  return lo + rng() * (hi - lo)
}
