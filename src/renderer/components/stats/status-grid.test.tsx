// @vitest-environment jsdom
import React from 'react'
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import StatusGrid from './status-grid'

const mocks = vi.hoisted(() => ({
  getAppUptime: vi.fn(),
  getNetworkHealthStats: vi.fn(),
  startNetworkHealthMonitor: vi.fn(),
  stopNetworkHealthMonitor: vi.fn(),
  onIpc: vi.fn(),
  localeDaysLabel: '天'
}))

vi.mock('@heroui/react', () => ({
  Card: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  CardBody: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Tooltip: ({
    children,
    content
  }: {
    children: React.ReactNode
    content?: React.ReactNode
  }) => (
    <div>
      {children}
      <div data-testid="health-tooltip">{content}</div>
    </div>
  )
}))

vi.mock('@renderer/api/stats', () => ({
  getAppUptime: mocks.getAppUptime,
  getNetworkHealthStats: mocks.getNetworkHealthStats,
  startNetworkHealthMonitor: mocks.startNetworkHealthMonitor,
  stopNetworkHealthMonitor: mocks.stopNetworkHealthMonitor
}))

vi.mock('@renderer/utils/ipc-channels', () => ({
  ON: { networkHealth: 'networkHealth' },
  onIpc: mocks.onIpc
}))

vi.mock('@renderer/store/use-app-store', () => ({
  useAppStore: (
    selector: (state: {
      appConfig?: { delayThresholds?: { good: number; fair: number } }
    }) => unknown
  ) => selector({ appConfig: { delayThresholds: { good: 200, fair: 500 } } })
}))

vi.mock('@renderer/store/use-connections-store', () => ({
  useConnectionsStore: (
    selector: (state: { connectionCount: number; memory: number }) => unknown
  ) => selector({ connectionCount: 3, memory: 1024 * 1024 })
}))

vi.mock('@renderer/i18n', () => ({
  useI18n: () => ({
    t: (key: string) => (key === 'stats.days' ? mocks.localeDaysLabel : key)
  })
}))

describe('StatusGrid', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
    mocks.localeDaysLabel = '天'
    mocks.getAppUptime.mockResolvedValue(90061)
    mocks.getNetworkHealthStats.mockResolvedValue({
      currentLatency: 42,
      currentDnsLatency: 12,
      avgLatency: 48,
      maxLatency: 65,
      minLatency: 35,
      jitter: 6,
      packetLoss: 5,
      uptime: 95.5,
      testCount: 20,
      failCount: 1
    })
    mocks.startNetworkHealthMonitor.mockResolvedValue(undefined)
    mocks.stopNetworkHealthMonitor.mockResolvedValue(undefined)
    mocks.onIpc.mockReturnValue(vi.fn())
    Object.defineProperty(document, 'hidden', { configurable: true, value: false })
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('pauses health monitoring while hidden, resumes on visibility, and does not restart on locale change', async () => {
    const { getByText, rerender, unmount } = render(<StatusGrid />)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(600)
    })

    expect(mocks.startNetworkHealthMonitor).toHaveBeenCalledTimes(1)
    expect(mocks.stopNetworkHealthMonitor).not.toHaveBeenCalled()
    expect(getByText('1天 01:01:01')).toBeTruthy()

    // Changing language creates a new `t` function reference, which must update the label
    // without tearing down and restarting the backend monitor.
    mocks.localeDaysLabel = 'd'
    rerender(<StatusGrid />)
    expect(getByText('1d 01:01:01')).toBeTruthy()
    expect(mocks.startNetworkHealthMonitor).toHaveBeenCalledTimes(1)
    expect(mocks.stopNetworkHealthMonitor).not.toHaveBeenCalled()

    Object.defineProperty(document, 'hidden', { configurable: true, value: true })
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(mocks.stopNetworkHealthMonitor).toHaveBeenCalledTimes(1)

    Object.defineProperty(document, 'hidden', { configurable: true, value: false })
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
      await Promise.resolve()
    })
    expect(mocks.startNetworkHealthMonitor).toHaveBeenCalledTimes(2)

    unmount()
    expect(mocks.stopNetworkHealthMonitor).toHaveBeenCalledTimes(2)
  })

  it('shows average latency, jitter, packet loss, and availability in the latency tooltip', async () => {
    let ipcHandler: ((info: unknown) => void) | undefined
    mocks.onIpc.mockImplementation((_channel: string, handler: (info: unknown) => void) => {
      ipcHandler = handler
      return vi.fn()
    })

    const { getByTestId } = render(<StatusGrid />)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(600)
    })

    const tooltip = getByTestId('health-tooltip')
    expect(tooltip.textContent).toContain('stats.avgLatency')
    expect(tooltip.textContent).toContain('48 ms')
    expect(tooltip.textContent).toContain('stats.jitter')
    expect(tooltip.textContent).toContain('6 ms')
    expect(tooltip.textContent).toContain('stats.packetLoss')
    expect(tooltip.textContent).toContain('5%')
    expect(tooltip.textContent).toContain('stats.uptimeRate')
    expect(tooltip.textContent).toContain('95.5%')

    act(() => {
      ipcHandler?.({
        currentLatency: 36,
        currentDnsLatency: 15,
        avgLatency: 40,
        maxLatency: 65,
        minLatency: 35,
        jitter: 4,
        packetLoss: 0,
        uptime: 100,
        testCount: 21,
        failCount: 0
      })
    })

    expect(tooltip.textContent).toContain('40 ms')
    expect(tooltip.textContent).toContain('4 ms')
    expect(tooltip.textContent).toContain('100%')
  })
})
