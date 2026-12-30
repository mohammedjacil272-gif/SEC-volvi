import { useEffect, useState } from 'react'

interface AnimatedNumberProps {
  value: number
  durationMs?: number
  decimals?: number
}

/**
 * Counts up a numeric KPI value from zero on initial mount using
 * cubic-out easing, respecting `prefers-reduced-motion`.
 */
export function AnimatedNumber({
  value,
  durationMs = 680,
  decimals = 0,
}: AnimatedNumberProps) {
  const [displayValue, setDisplayValue] = useState(0)

  useEffect(() => {
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches

    if (prefersReducedMotion || durationMs <= 0) {
      setDisplayValue(value)
      return
    }

    let rafId = 0
    const start = performance.now()
    const from = 0

    const tick = (now: number) => {
      const elapsed = now - start
      const progress = Math.min(1, elapsed / durationMs)
      const eased = 1 - Math.pow(1 - progress, 3)
      setDisplayValue(from + (value - from) * eased)
      if (progress < 1) {
        rafId = window.requestAnimationFrame(tick)
      }
    }

    rafId = window.requestAnimationFrame(tick)
    return () => window.cancelAnimationFrame(rafId)
  }, [value, durationMs])

  return (
    <span className="tabular-nums">
      {decimals > 0
        ? displayValue.toFixed(decimals)
        : Math.round(displayValue).toLocaleString()}
    </span>
  )
}
