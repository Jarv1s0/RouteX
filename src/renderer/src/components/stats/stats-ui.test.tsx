// @vitest-environment jsdom
import React from 'react'
import { HeroUIProvider } from '@heroui/react'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import TrafficOverview from './traffic-overview'
import { TrafficRankingCard } from './traffic-ranking'
import RealtimeMetricsPanel from './realtime-metrics-panel'
import RuleDetailList from './rule-detail-list'
import { notifyError } from '@renderer/utils/notify'

vi.mock('@renderer/utils/notify', () => ({ notifyError: vi.fn() }))

vi.stubGlobal(
  'ResizeObserver',
  class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
)

vi.mock('next-themes', () => ({
  useTheme: () => ({ theme: 'light', systemTheme: 'light' })
}))

vi.mock('@renderer/i18n', () => ({
  useI18n: () => ({ t: (key: string) => key })
}))

vi.mock('./traffic-echart', () => ({
  default: ({ option }: { option: { series?: Array<{ data?: number[] }> } }) => (
    <div
      data-testid="traffic-echart-mock"
      data-series-points={JSON.stringify((option.series || []).map((item) => item.data || []))}
    />
  )
}))

vi.mock('@renderer/store/use-connections-store', () => ({
  useConnectionsStore: {
    getState: () => ({
      connectionCount: 12,
      trackedConnectionCount: 18,
      activeConnections: [],
      closedConnections: [],
      memory: 64 * 1024 * 1024
    })
  }
}))

describe('stats UI components', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    cleanup()
  })

  it('renders route percentages and period bento tiles in TrafficOverview', () => {
    render(
      <HeroUIProvider>
        <TrafficOverview
          sessionUpload={256 * 1024 * 1024}
          sessionDownload={768 * 1024 * 1024}
          todayUpload={100 * 1024 * 1024}
          todayDownload={200 * 1024 * 1024}
          sessionProxy={250 * 1024 * 1024}
          sessionDirect={750 * 1024 * 1024}
          weekUpload={500 * 1024 * 1024}
          weekDownload={1500 * 1024 * 1024}
          monthUpload={1024 * 1024 * 1024}
          monthDownload={3072 * 1024 * 1024}
        />
      </HeroUIProvider>
    )

    expect(screen.getByText('25%')).toBeTruthy()
    expect(screen.getByText('75%')).toBeTruthy()
    expect(screen.getByText('stats.today')).toBeTruthy()
    expect(screen.getByText('stats.thisWeek')).toBeTruthy()
    expect(screen.getByText('stats.thisMonth')).toBeTruthy()
  })

  it('orders rule ranking by traffic to match progress bars and supports rule click', () => {
    const onSelectRule = vi.fn()
    const ruleStats = new Map([
      ['RuleSet,china', { hits: 20, upload: 100 * 1024, download: 400 * 1024 }],
      ['RuleSet,ai', { hits: 4, upload: 2 * 1024 * 1024, download: 38 * 1024 * 1024 }]
    ])

    render(
      <HeroUIProvider>
        <TrafficRankingCard
          ruleStats={ruleStats}
          ruleHitDetails={new Map()}
          onSelectRule={onSelectRule}
        />
      </HeroUIProvider>
    )

    const aiLabel = screen.getByText('ai')
    const chinaLabel = screen.getByText('china')
    expect(
      Boolean(aiLabel.compareDocumentPosition(chinaLabel) & Node.DOCUMENT_POSITION_FOLLOWING)
    ).toBe(true)

    fireEvent.click(aiLabel)
    expect(onSelectRule).toHaveBeenCalledWith('RuleSet,ai')

    const hitsValue = screen.getByText('4')
    const hitsSuffix = hitsValue.nextElementSibling
    const hitsWrapper = hitsValue.parentElement
    expect(hitsWrapper?.textContent).toBe('4stats.hitsSuffix')
    expect(hitsWrapper?.className).not.toContain('border')
    expect(hitsWrapper?.className).not.toContain('bg-default-100')
    expect(hitsValue.className).toContain('font-mono')
    expect(hitsSuffix?.className).not.toContain('font-mono')
    expect(hitsWrapper?.parentElement?.className).not.toContain('font-mono')
    expect(screen.getByText('40.00 MB').className).toContain('text-right')
  })

  it('avoids 32 zero-padded points on initial render in RealtimeMetricsPanel', async () => {
    render(
      <HeroUIProvider>
        <RealtimeMetricsPanel />
      </HeroUIProvider>
    )

    const charts = await screen.findAllByTestId('traffic-echart-mock')
    expect(charts.length).toBe(2)

    const firstChartSeries = JSON.parse(charts[0].getAttribute('data-series-points') || '[]')
    expect(firstChartSeries[0]).toEqual([12, 12])
    expect(screen.getAllByText('64.0 MB')).toHaveLength(2)
  })

  it('renders RuleDetailList and confirms copying only after the clipboard write succeeds', async () => {
    let completeCopy!: () => void
    const writeText = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          completeCopy = resolve
        })
    )
    Object.assign(navigator, { clipboard: { writeText } })

    render(
      <HeroUIProvider>
        <RuleDetailList
          selectedRule="RuleSet,china"
          ruleSummary={{ hits: 12, upload: 1024, download: 2048 }}
          details={[
            {
              id: 'hit-1',
              time: '22:14:27',
              host: 'frontier-im.douyin.com',
              process: 'chrome.exe',
              proxy: 'DIRECT',
              upload: 512,
              download: 1536
            },
            {
              id: 'hit-2',
              time: '2026-12-08T14:15:09.000Z',
              host: 'api.example.com',
              process: '/usr/bin/curl',
              proxy: '🇭🇰 Hong Kong 01',
              upload: 256,
              download: 512
            }
          ]}
        />
      </HeroUIProvider>
    )

    expect(screen.getByText('RuleSet,china')).toBeTruthy()
    expect(screen.getByText('12')).toBeTruthy()
    expect(screen.getByText('chrome')).toBeTruthy()
    expect(screen.getByText('curl')).toBeTruthy()
    expect(screen.getByText('frontier-im.douyin.com')).toBeTruthy()
    expect(screen.getByText('22:14:27')).toBeTruthy()
    expect(screen.getByText('DIRECT')).toBeTruthy()
    expect(screen.getByText('Hong Kong 01')).toBeTruthy()

    const copyButtons = screen.getAllByRole('button', { name: 'common.copy' })
    fireEvent.click(copyButtons[0])
    expect(writeText).toHaveBeenCalledWith('frontier-im.douyin.com')
    expect(copyButtons[0].className).not.toContain('text-success')
    await act(async () => completeCopy())
    expect(copyButtons[0].className).toContain('text-success')
    expect(notifyError).not.toHaveBeenCalled()
  })

  it.each(['rejected', 'unavailable'])(
    'reports a %s clipboard without confirming success',
    async (mode) => {
      const error = new Error('Clipboard permission denied')
      Object.assign(navigator, {
        clipboard:
          mode === 'unavailable' ? undefined : { writeText: vi.fn().mockRejectedValue(error) }
      })
      render(
        <HeroUIProvider>
          <RuleDetailList
            details={[
              {
                id: 'hit-1',
                time: '22:14:27',
                host: 'example.com',
                process: 'curl',
                proxy: 'DIRECT',
                upload: 0,
                download: 0
              }
            ]}
          />
        </HeroUIProvider>
      )
      const copyButton = screen.getByRole('button', { name: 'common.copy' })
      fireEvent.click(copyButton)
      await waitFor(() => expect(notifyError).toHaveBeenCalledOnce())
      expect(notifyError).toHaveBeenCalledWith(
        mode === 'unavailable' ? expect.any(TypeError) : error
      )
      expect(copyButton.className).not.toContain('text-success')
    }
  )

  it('pauses 1Hz sampling in RealtimeMetricsPanel while hidden and resumes on visibilitychange', async () => {
    vi.useFakeTimers()
    let hidden = false
    Object.defineProperty(document, 'hidden', {
      configurable: true,
      get: () => hidden
    })

    try {
      render(
        <HeroUIProvider>
          <RealtimeMetricsPanel />
        </HeroUIProvider>
      )

      await act(async () => {
        await Promise.resolve()
      })
      const getSeriesLength = () => {
        const charts = screen.getAllByTestId('traffic-echart-mock')
        const series = JSON.parse(charts[0].getAttribute('data-series-points') || '[]')
        return series[0]?.length ?? 0
      }

      const initialLength = getSeriesLength()
      hidden = true
      await act(async () => {
        await vi.advanceTimersByTimeAsync(3000)
      })
      expect(getSeriesLength()).toBe(initialLength)

      hidden = false
      await act(async () => {
        document.dispatchEvent(new Event('visibilitychange'))
      })
      expect(getSeriesLength()).toBeGreaterThan(initialLength)
    } finally {
      Object.defineProperty(document, 'hidden', {
        configurable: true,
        value: false
      })
      vi.useRealTimers()
    }
  })

  it('renders empty state in RuleDetailList when no records exist', () => {
    render(
      <HeroUIProvider>
        <RuleDetailList details={[]} selectedRule="RuleSet,empty" />
      </HeroUIProvider>
    )

    expect(screen.getByText('stats.noDetailRecords')).toBeTruthy()
  })
})
