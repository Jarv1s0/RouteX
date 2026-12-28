// @vitest-environment jsdom
import React from 'react'
import { HeroUIProvider } from '@heroui/react'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import Proxies, { constrainGroupDragTransform } from './proxies'

function makeGroup(name: string, nowName: string): ControllerMixedGroup {
  return {
    alive: true,
    extra: {},
    history: [],
    interface: '',
    mptcp: false,
    smux: false,
    tfo: false,
    udp: true,
    uot: false,
    xudp: false,
    name,
    type: 'Selector',
    now: nowName,
    all: [
      {
        id: nowName,
        name: nowName,
        type: 'Shadowsocks',
        history: [{ time: '2026-11-25T00:00:00Z', delay: 90 }],
        extra: {},
        alive: true,
        tfo: false,
        xudp: false,
        udp: true,
        uot: false,
        mptcp: false,
        smux: false,
        'dialer-proxy': '',
        'routing-mark': 0,
        interface: ''
      }
    ],
    hidden: false,
    icon: ''
  }
}

const mocks = vi.hoisted(() => ({
  groups: [makeGroup('Proxy', 'US-01'), makeGroup('AI', 'JP-01')],
  onGroupDelay: vi.fn(),
  patchAppConfig: vi.fn().mockResolvedValue(undefined)
}))

let resizeObserverCallback: ResizeObserverCallback | undefined

vi.stubGlobal(
  'ResizeObserver',
  class {
    constructor(callback: ResizeObserverCallback) {
      resizeObserverCallback = callback
    }

    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
)

vi.mock('@renderer/i18n', () => ({
  useI18n: () => ({ t: (key: string) => key }),
  translate: (key: string) => key
}))
vi.mock('@renderer/hooks/use-app-config', () => ({
  useAppConfig: () => ({
    appConfig: {
      proxyDisplayLayout: 'double',
      proxyDisplayOrder: 'default',
      autoCloseConnection: true,
      proxyCols: 'auto',
      groupOrder: [],
      autoDelayTestOnShow: false,
      delayTestConcurrency: 4
    },
    patchAppConfig: mocks.patchAppConfig
  })
}))
vi.mock('@renderer/store/use-app-store', () => ({
  useAppStore: (
    selector: (state: {
      appConfig?: { delayThresholds?: { good: number; fair: number } }
    }) => unknown
  ) => selector({ appConfig: { delayThresholds: { good: 200, fair: 500 } } })
}))
vi.mock('@renderer/hooks/use-controled-mihomo-config', () => ({
  useControledMihomoConfig: () => ({ controledMihomoConfig: { mode: 'rule' } })
}))
vi.mock('@renderer/hooks/use-groups', () => ({
  useGroups: () => ({ groups: mocks.groups, mutate: vi.fn(), isLoading: false })
}))
vi.mock('@renderer/hooks/use-proxy-delay-runner', () => ({
  useProxyDelayRunner: () => ({
    delaying: {},
    delayingProxies: {},
    runDelayTargets: vi.fn(),
    onChangeProxy: vi.fn(),
    onProxyDelay: vi.fn(),
    onGroupDelay: mocks.onGroupDelay,
    delayOpenedGroup: vi.fn()
  })
}))
vi.mock('@renderer/hooks/use-proxy-auto-delay', () => ({
  useProxyAutoDelay: vi.fn()
}))
vi.mock('@renderer/utils/init', () => ({ platform: 'win32', version: '4.6.0' }))
vi.mock('@renderer/api/resource', () => ({ getImageDataURL: vi.fn() }))
vi.mock('@renderer/components/base/base-page', () => ({
  default: ({ title, children }: React.PropsWithChildren<{ title?: React.ReactNode }>) => (
    <div>
      <div>{title}</div>
      <div>{children}</div>
    </div>
  )
}))
vi.mock('@renderer/components/proxies/proxy-setting-modal', () => ({ default: () => null }))
vi.mock('@renderer/components/proxies/proxy-item', () => ({
  default: ({ proxy }: { proxy: { name: string } }) => (
    <div data-testid="drawer-node">{proxy.name}</div>
  )
}))
vi.mock('react-virtuoso', () => ({
  Virtuoso: ({
    data,
    itemContent
  }: {
    data: unknown[]
    itemContent: (index: number, item: unknown) => React.ReactNode
  }) => <div>{data.map((item, index) => itemContent(index, item))}</div>
}))

beforeEach(() => {
  vi.clearAllMocks()
  mocks.groups = [makeGroup('Proxy', 'US-01'), makeGroup('AI', 'JP-01')]
  resizeObserverCallback = undefined
})

afterEach(cleanup)

it('switches drawer directly when clicking another card without closing first, and closes on blank click', () => {
  render(
    <HeroUIProvider>
      <Proxies />
    </HeroUIProvider>
  )

  expect(screen.queryByRole('complementary')).toBeNull()

  fireEvent.click(screen.getByText('Proxy'))
  const proxyDrawer = screen.getByRole('complementary', { name: 'Proxy' })
  expect(proxyDrawer.className).toContain('shrink-0')
  expect(proxyDrawer.className).not.toContain('absolute')
  expect(screen.getByTestId('drawer-node').textContent).toBe('US-01')

  // Clicking another card directly switches the drawer without needing to close first
  fireEvent.click(screen.getByText('AI'))
  expect(screen.getByRole('complementary', { name: 'AI' })).toBeTruthy()
  expect(screen.getByTestId('drawer-node').textContent).toBe('JP-01')

  // Search bar is collapsed by default and expands from the header icon button
  expect(screen.queryByPlaceholderText('page.proxies.searchNodes')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'page.proxies.searchNodes' }))
  const searchInput = screen.getByPlaceholderText('page.proxies.searchNodes')
  fireEvent.change(searchInput, { target: { value: 'missing' } })
  expect(screen.queryByTestId('drawer-node')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'page.proxies.searchNodes' }))
  expect(screen.queryByPlaceholderText('page.proxies.searchNodes')).toBeNull()
  expect(screen.getByTestId('drawer-node').textContent).toBe('JP-01')

  // Clicking blank space outside cards closes the drawer
  const scrollContainer = screen.getByTestId('proxies-scroll-container')
  expect(scrollContainer).toBeTruthy()
  fireEvent.click(scrollContainer as Element)
  expect(screen.getByRole('complementary', { name: 'AI' }).className).toContain('pointer-events-none')
})

it('keeps the split drawer at common scaled window widths', () => {
  render(
    <HeroUIProvider>
      <Proxies />
    </HeroUIProvider>
  )

  act(() => {
    resizeObserverCallback?.(
      [{ contentRect: { width: 640 } } as ResizeObserverEntry],
      {} as ResizeObserver
    )
  })
  fireEvent.click(screen.getByText('Proxy'))

  const drawer = screen.getByRole('complementary', { name: 'Proxy' })
  expect(drawer.className).toContain('shrink-0')
  expect(drawer.className).not.toContain('absolute')

  act(() => {
    resizeObserverCallback?.(
      [{ contentRect: { width: 600 } } as ResizeObserverEntry],
      {} as ResizeObserver
    )
  })
  expect(drawer.className).toContain('absolute')
})

it('closes the drawer when clicking the active group card again or clicking the drawer header summary', () => {
  vi.useFakeTimers()
  try {
    render(
      <HeroUIProvider>
        <Proxies />
      </HeroUIProvider>
    )

    const scrollContainer = screen.getByTestId('proxies-scroll-container')

    // Open Proxy drawer via left card, wait for double-rAF GPU enter, then click the same card again to collapse
    fireEvent.click(within(scrollContainer).getByText('Proxy'))
    act(() => {
      vi.advanceTimersByTime(40)
    })
    const proxyDrawer = screen.getByRole('complementary', { name: 'Proxy' })
    expect(proxyDrawer.className).toContain('transition-[transform,translate,scale,opacity]')
    expect(proxyDrawer.className).not.toContain('pointer-events-none')
    expect(proxyDrawer.className).not.toContain('absolute')
    expect(screen.getByTestId('drawer-node').textContent).toBe('US-01')

    fireEvent.click(within(scrollContainer).getByText('Proxy'))
    expect(proxyDrawer.className).toContain('pointer-events-none')
    expect(proxyDrawer.className).toContain('absolute')
    expect(screen.getByTestId('drawer-node').textContent).toBe('US-01')

    act(() => {
      vi.advanceTimersByTime(180)
    })
    expect(screen.queryByRole('complementary')).toBeNull()

    // Re-open Proxy drawer, verify header action buttons do not close it, then click summary header to collapse
    fireEvent.click(within(scrollContainer).getByText('Proxy'))
    act(() => {
      vi.advanceTimersByTime(40)
    })
    const reopenedDrawer = screen.getByRole('complementary', { name: 'Proxy' })
    expect(reopenedDrawer.className).not.toContain('pointer-events-none')

    fireEvent.click(
      within(reopenedDrawer).getByRole('button', { name: 'page.proxies.searchNodes' })
    )
    expect(screen.getByPlaceholderText('page.proxies.searchNodes')).toBeTruthy()
    expect(reopenedDrawer.className).not.toContain('pointer-events-none')

    fireEvent.click(within(reopenedDrawer).getByRole('button', { name: 'proxies.testGroup' }))
    expect(mocks.onGroupDelay).toHaveBeenCalledTimes(1)
    expect(reopenedDrawer.className).not.toContain('pointer-events-none')

    fireEvent.click(within(reopenedDrawer).getByRole('button', { name: 'common.close Proxy' }))
    expect(reopenedDrawer.className).toContain('pointer-events-none')
    expect(reopenedDrawer.className).toContain('absolute')
    expect(screen.getByPlaceholderText('page.proxies.searchNodes')).toBeTruthy()
    expect(screen.getByTestId('drawer-node').textContent).toBe('US-01')

    act(() => {
      vi.advanceTimersByTime(180)
    })
    expect(screen.queryByRole('complementary')).toBeNull()
    expect(screen.queryByPlaceholderText('page.proxies.searchNodes')).toBeNull()
    expect(screen.queryByTestId('drawer-node')).toBeNull()
  } finally {
    vi.useRealTimers()
  }
})

it('keeps the group summary non-dismissible in single group mode', () => {
  mocks.groups = [makeGroup('Proxy', 'US-01')]

  render(
    <HeroUIProvider>
      <Proxies />
    </HeroUIProvider>
  )

  expect(screen.getByText('Proxy')).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'common.close Proxy' })).toBeNull()
})

it('locks group drag horizontally in single-column mode and clamps to container in multi-column mode', () => {
  const baseTransform = { x: 180, y: 42, scaleX: 1, scaleY: 1 }

  expect(
    constrainGroupDragTransform(
      baseTransform,
      { left: 8, right: 328, width: 320 },
      { left: 0, right: 340, width: 340 },
      true
    )
  ).toEqual({ x: 0, y: 42, scaleX: 1, scaleY: 1 })

  expect(
    constrainGroupDragTransform(
      baseTransform,
      { left: 300, right: 580, width: 280 },
      { left: 0, right: 600, width: 600 },
      false
    )
  ).toEqual({ x: 20, y: 42, scaleX: 1, scaleY: 1 })

  expect(
    constrainGroupDragTransform(
      { x: -400, y: 12, scaleX: 1, scaleY: 1 },
      { left: 300, right: 580, width: 280 },
      { left: 0, right: 600, width: 600 },
      false
    )
  ).toEqual({ x: -300, y: 12, scaleX: 1, scaleY: 1 })
})

it('supports hiding timed-out nodes and cycling node sort order from the drawer header', () => {
  const proxyGroup = makeGroup('Proxy', 'US-01')
  proxyGroup.all.push({
    ...proxyGroup.all[0],
    id: 'Dead-01',
    name: 'Dead-01',
    history: [{ time: '2026-11-25T00:00:00Z', delay: 0 }]
  })
  mocks.groups = [proxyGroup, makeGroup('AI', 'JP-01')]

  render(
    <HeroUIProvider>
      <Proxies />
    </HeroUIProvider>
  )

  fireEvent.click(screen.getByText('Proxy'))
  expect(screen.getAllByTestId('drawer-node').map((el) => el.textContent)).toEqual([
    'US-01',
    'Dead-01'
  ])

  fireEvent.click(screen.getByRole('button', { name: 'proxies.hideTimeout' }))
  expect(screen.getAllByTestId('drawer-node').map((el) => el.textContent)).toEqual(['US-01'])

  fireEvent.click(screen.getByRole('button', { name: 'proxies.showTimeout' }))
  expect(screen.getAllByTestId('drawer-node').map((el) => el.textContent)).toEqual([
    'US-01',
    'Dead-01'
  ])

  fireEvent.click(screen.getByRole('button', { name: 'proxies.quickSortTitle' }))
  expect(mocks.patchAppConfig).toHaveBeenCalledWith({ proxyDisplayOrder: 'delay' })
})
