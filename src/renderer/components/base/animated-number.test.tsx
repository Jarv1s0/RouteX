// @vitest-environment jsdom
import React from 'react'
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AnimatedNumber from './animated-number'

describe('AnimatedNumber', () => {
  let rafQueue: Array<{ id: number; callback: FrameRequestCallback }> = []
  let nextRafId = 1
  let nowPerf = 1000

  beforeEach(() => {
    rafQueue = []
    nextRafId = 1
    nowPerf = 1000

    vi.spyOn(performance, 'now').mockImplementation(() => nowPerf)
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      const id = nextRafId++
      rafQueue.push({ id, callback })
      return id
    })
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => {
      rafQueue = rafQueue.filter((item) => item.id !== id)
    })
    Object.defineProperty(document, 'hidden', { configurable: true, value: false })
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  function flushFramesAt(perfTime: number): void {
    nowPerf = perfTime
    const pending = rafQueue
    rafQueue = []
    for (const item of pending) {
      item.callback(perfTime)
    }
  }

  it('updates DOM textContent directly across frames without React re-renders', () => {
    const onRender = vi.fn()
    const { container, rerender } = render(
      <React.Profiler id="animated-number" onRender={onRender}>
        <AnimatedNumber end={0} decimals={1} duration={0.4} preserveValue />
      </React.Profiler>
    )

    expect(container.textContent).toBe('0.0')
    expect(onRender).toHaveBeenCalledTimes(1)

    rerender(
      <React.Profiler id="animated-number" onRender={onRender}>
        <AnimatedNumber end={100} decimals={1} duration={0.4} preserveValue />
      </React.Profiler>
    )
    expect(onRender).toHaveBeenCalledTimes(2)
    expect(rafQueue).toHaveLength(1)

    act(() => {
      flushFramesAt(1200)
    })
    expect(container.textContent).toBe('50.0')
    expect(onRender).toHaveBeenCalledTimes(2)

    act(() => {
      flushFramesAt(1400)
    })
    expect(container.textContent).toBe('100.0')
    expect(onRender).toHaveBeenCalledTimes(2)
    expect(rafQueue).toHaveLength(0)
  })

  it('jumps directly to target value when document is hidden or reduced motion is preferred', () => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true })
    const { container, rerender } = render(
      <AnimatedNumber end={10} decimals={0} duration={0.4} preserveValue />
    )

    rerender(<AnimatedNumber end={250} decimals={0} duration={0.4} preserveValue />)
    expect(rafQueue).toHaveLength(0)
    expect(container.textContent).toBe('250')

    Object.defineProperty(document, 'hidden', { configurable: true, value: false })
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: vi.fn().mockReturnValue({ matches: true })
    })

    rerender(<AnimatedNumber end={500} decimals={0} duration={0.4} preserveValue />)
    expect(rafQueue).toHaveLength(0)
    expect(container.textContent).toBe('500')
  })
})
