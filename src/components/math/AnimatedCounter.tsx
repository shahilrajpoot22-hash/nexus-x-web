import { useEffect, useRef, useState } from 'react'
import { prefersReducedMotion } from '../../utils/riskColor'

interface AnimatedCounterProps {
  value: number
  decimals?: number
  prefix?: string
  suffix?: string
  durationMs?: number
  className?: string
}

export function AnimatedCounter({
  value,
  decimals = 3,
  prefix = '',
  suffix = '',
  durationMs = 360,
  className,
}: AnimatedCounterProps) {
  const [displayValue, setDisplayValue] = useState(value)
  const prevRef = useRef(value)

  useEffect(() => {
    if (prefersReducedMotion()) {
      prevRef.current = value
      setDisplayValue(value)
      return
    }

    const from = prevRef.current
    const to = value
    if (Math.abs(to - from) < 1e-7) {
      setDisplayValue(to)
      return
    }

    const start = performance.now()
    let rafId = 0

    const tick = (now: number) => {
      const elapsed = now - start
      const t = Math.min(1, elapsed / durationMs)
      const eased = 1 - Math.pow(1 - t, 3)
      setDisplayValue(from + (to - from) * eased)
      if (t < 1) {
        rafId = requestAnimationFrame(tick)
      } else {
        prevRef.current = to
      }
    }

    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
  }, [value, durationMs])

  return (
    <span className={className ? `mono ${className}` : 'mono'}>
      {prefix}
      {displayValue.toFixed(decimals)}
      {suffix}
    </span>
  )
}
