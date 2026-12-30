import { useEffect, useRef, useState } from 'react'

/** Animated number that counts up from 0 to the target value. */
export function CountUp({ value, duration = 800, className }: {
  value: number
  duration?: number
  className?: string
}) {
  const [display, setDisplay] = useState(0)
  const frame = useRef(0)

  useEffect(() => {
    const start = performance.now()
    const from = 0
    const tick = (now: number) => {
      const progress = Math.min((now - start) / duration, 1)
      const eased = 1 - Math.pow(1 - progress, 3)
      setDisplay(Math.round(from + (value - from) * eased))
      if (progress < 1) frame.current = requestAnimationFrame(tick)
    }
    frame.current = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame.current)
  }, [value, duration])

  return <span className={className}>{display.toLocaleString()}</span>
}
