// @vitest-environment jsdom
import React from 'react'
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ConnCard from './conn-card'

const mocks = vi.hoisted(() => ({
  trafficHandler: null as ((info: { up: number; down: number }) => void) | null
}))

vi.mock('@heroui/react', () => ({
  Button: ({ children }: { children: React.ReactNode }) => <button>{children}</button>,
  Card: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  CardBody: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Tooltip: ({ children }: { children: React.ReactNode }) => <div>{children}</div>
}))

vi.mock('react-router-dom', () => ({
  useLocation: () => ({ pathname: '/proxies' })
}))

vi.mock('@renderer/routes', () => ({
  navigateSidebarRoute: vi.fn(),
  preloadSidebarRoute: vi.fn()
}))

vi.mock('@renderer/store/use-connections-store', () => ({
  warmConnectionSnapshot: vi.fn()
}))

vi.mock('@renderer/api/mihomo', () => ({
  subscribeDesktopTraffic: (handler: (info: { up: number; down: number }) => void) => {
    mocks.trafficHandler = handler
    return () => {
      mocks.trafficHandler = null
    }
  }
}))

vi.mock('./traffic-chart', () => ({
  default: () => <div data-testid="traffic-chart" />
}))

vi.mock('@renderer/i18n', () => ({
  useI18n: () => ({ t: (key: string) => key })
}))

describe('ConnCard speed animation', () => {
  let rafQueue: Array<{ id: number; callback: FrameRequestCallback }> = []
  let nextRafId = 1
  let nowPerf = 1000
  let nowDate = 10_000

  beforeEach(() => {
    rafQueue = []
    nextRafId = 1
    nowPerf = 1000
    nowDate = 10_000
    mocks.trafficHandler = null

    vi.spyOn(Date, 'now').mockImplementation(() => nowDate)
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

  it('animates smoothly within the same unit over 350ms and switches immediately across unit boundaries', () => {
    const { container } = render(<ConnCard />)

    // First sample: 200 B/s download (stays in B unit -> animates 0 -> 200 over 350ms)
    act(() => {
      mocks.trafficHandler?.({ up: 0, down: 200 })
    })
    expect(rafQueue.length).toBe(1)

    // Midpoint at 175ms -> ~100 B/s
    act(() => {
      flushFramesAt(1175)
    })
    expect(container.textContent).toContain('100.0')

    // End at 350ms -> exact 200.0 B/s and no more frames queued
    act(() => {
      flushFramesAt(1350)
    })
    expect(container.textContent).toContain('200.0')
    expect(rafQueue).toHaveLength(0)

    // Advance clock > 1s and cross unit boundary: 200 B/s -> 2.00 KB/s (2048 B/s)
    // Must switch immediately without interpolating from 200 down to 2.00
    nowDate += 1100
    nowPerf = 3000
    act(() => {
      mocks.trafficHandler?.({ up: 0, down: 2048 })
    })
    expect(rafQueue).toHaveLength(0)
    expect(container.textContent).toContain('2.00')
    expect(container.textContent).toContain('KB/s')
    expect(container.textContent).not.toContain('2.000')
  })
})
