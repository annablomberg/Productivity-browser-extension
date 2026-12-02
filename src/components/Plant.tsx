import { useLayoutEffect, useRef } from 'react'
import plantSvg from '../assets/pixel_plant_animated.svg?raw'

type PlantProps = {
  isRunning: boolean | null
  size?: number
}

const HEALTHY_TIME = 4.7
const DEAD_TIME = 12.4
const TRANSITION_MS = 1800

export function Plant({ isRunning, size = 160 }: PlantProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const previousRunning = useRef<boolean | null>(null)

  useLayoutEffect(() => {
    const svg = containerRef.current?.querySelector('svg')
    if (!svg) return

    svg.pauseAnimations()
    svg.style.width = '100%'
    svg.style.height = '100%'
    svg.style.display = 'block'
    svg.setAttribute('aria-hidden', 'true')

    if (previousRunning.current === null) {
      svg.setCurrentTime(isRunning ? HEALTHY_TIME : DEAD_TIME)
      previousRunning.current = isRunning
      return
    }

    if (isRunning === null || isRunning === previousRunning.current) return
    previousRunning.current = isRunning

    const from = Math.max(HEALTHY_TIME, Math.min(DEAD_TIME, svg.getCurrentTime()))
    const to = isRunning ? HEALTHY_TIME : DEAD_TIME
    const duration = Math.abs(to - from) / (DEAD_TIME - HEALTHY_TIME) * TRANSITION_MS
    if (duration === 0) return

    const startedAt = performance.now()
    let frame = 0
    const animate = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / duration)
      svg.setCurrentTime(from + (to - from) * progress)
      if (progress < 1) frame = requestAnimationFrame(animate)
    }
    frame = requestAnimationFrame(animate)
    return () => cancelAnimationFrame(frame)
  }, [isRunning])

  return (
    <div
      ref={containerRef}
      role="img"
      aria-label={isRunning ? 'Healthy plant' : 'Dead plant'}
      style={{ width: size, height: size }}
      dangerouslySetInnerHTML={{ __html: plantSvg }}
    />
  )
}
