import React from 'react'

interface AnimatedNumberProps {
  end: number
  decimals?: number
  duration?: number
  preserveValue?: boolean
  className?: string
}

function formatAnimatedValue(value: number, decimals: number): string {
  return decimals > 0 ? value.toFixed(decimals) : Math.round(value).toString()
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

const AnimatedNumber: React.FC<AnimatedNumberProps> = ({
  end,
  decimals = 0,
  duration = 0.35,
  preserveValue = false,
  className
}) => {
  const spanRef = React.useRef<HTMLSpanElement>(null)
  const latestValueRef = React.useRef(end)
  const initialContentRef = React.useRef(formatAnimatedValue(end, decimals))

  React.useEffect(() => {
    const startValue = preserveValue ? latestValueRef.current : 0
    const writeText = (value: number): void => {
      const node = spanRef.current
      if (!node) return
      const nextText = formatAnimatedValue(value, decimals)
      if (node.textContent !== nextText) {
        node.textContent = nextText
      }
    }

    if (
      duration <= 0 ||
      startValue === end ||
      (typeof document !== 'undefined' && document.hidden) ||
      prefersReducedMotion()
    ) {
      latestValueRef.current = end
      writeText(end)
      return
    }

    const startTime = performance.now()
    const durationMs = duration * 1000
    let frameId = 0

    const tick = (now: number): void => {
      if (typeof document !== 'undefined' && document.hidden) {
        latestValueRef.current = end
        writeText(end)
        return
      }

      const progress = Math.min((now - startTime) / durationMs, 1)
      const nextValue = startValue + (end - startValue) * progress

      latestValueRef.current = nextValue
      writeText(nextValue)

      if (progress < 1) {
        frameId = window.requestAnimationFrame(tick)
        return
      }

      latestValueRef.current = end
      writeText(end)
    }

    frameId = window.requestAnimationFrame(tick)

    return () => {
      window.cancelAnimationFrame(frameId)
    }
  }, [decimals, duration, end, preserveValue])

  return (
    <span ref={spanRef} className={className}>
      {initialContentRef.current}
    </span>
  )
}

export default React.memo(AnimatedNumber)

