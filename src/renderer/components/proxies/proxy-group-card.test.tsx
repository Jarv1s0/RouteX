// @vitest-environment jsdom
import React from 'react'
import { HeroUIProvider } from '@heroui/react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ProxyGroupCard } from './proxy-group-card'

vi.mock('@renderer/i18n', () => ({
  useI18n: () => ({ t: (key: string) => key }),
  translate: (key: string) => key
}))
vi.mock('@renderer/api/resource', () => ({ getImageDataURL: vi.fn() }))
vi.mock('@renderer/store/use-app-store', () => ({
  useAppStore: (
    selector: (state: {
      appConfig?: { delayThresholds?: { good: number; fair: number } }
    }) => unknown
  ) => selector({ appConfig: { delayThresholds: { good: 200, fair: 500 } } })
}))

const sampleGroup: ControllerMixedGroup = {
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
  name: 'AI',
  type: 'Selector',
  now: 'US-Node',
  all: [
    {
      id: 'US-Node',
      name: 'US-Node',
      type: 'Shadowsocks',
      history: [{ time: '2026-11-25T00:00:00Z', delay: 120 }],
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

beforeEach(() => {
  vi.clearAllMocks()
})

afterEach(cleanup)

it('renders grid card and triggers group delay without opening drawer', () => {
  const onOpen = vi.fn()
  const onGroupDelay = vi.fn().mockResolvedValue(undefined)

  const { container } = render(
    <HeroUIProvider>
      <ProxyGroupCard
        group={sampleGroup}
        active={false}
        onOpen={onOpen}
        delaying={false}
        currentDelay={120}
        liveCount={1}
        onGroupDelay={onGroupDelay}
      />
    </HeroUIProvider>
  )

  expect(screen.getByText('AI')).toBeTruthy()
  expect(screen.getByTitle('US-Node')).toBeTruthy()
  expect(container.querySelectorAll('.flag-emoji')).toHaveLength(1)
  expect(screen.getByText('120')).toBeTruthy()

  fireEvent.click(screen.getByRole('button', { name: 'proxies.testGroup' }))
  expect(onGroupDelay).toHaveBeenCalledTimes(1)
  expect(onOpen).not.toHaveBeenCalled()

  fireEvent.click(screen.getByText('AI'))
  expect(onOpen).toHaveBeenCalledTimes(1)

  const cardEl = container.querySelector('[data-proxy-group-card="true"]')!
  expect(cardEl.getAttribute('role')).toBeNull()
  expect(cardEl.querySelectorAll('[role="button"]')).toHaveLength(1)
})

it('shows the selected country flag alongside the policy group icon', () => {
  const group: ControllerMixedGroup = {
    ...sampleGroup,
    icon: 'google.png'
  }

  const { container } = render(
    <HeroUIProvider>
      <ProxyGroupCard
        group={group}
        active={false}
        onOpen={vi.fn()}
        delaying={false}
        currentDelay={120}
        liveCount={1}
        onGroupDelay={vi.fn().mockResolvedValue(undefined)}
      />
    </HeroUIProvider>
  )

  expect(container.querySelectorAll('img')).toHaveLength(1)
  expect(container.querySelectorAll('.flag-emoji')).toHaveLength(1)
})

it('keeps the group icon and selected proxy icon while avoiding an extra flag glyph', () => {
  const group: ControllerMixedGroup = {
    ...sampleGroup,
    name: '美国',
    now: 'US 美国-Texas',
    icon: 'us-group-flag.png',
    all: [
      {
        ...sampleGroup.all[0],
        id: 'US 美国-Texas',
        name: 'US 美国-Texas',
        icon: 'us-proxy-flag.png'
      }
    ]
  }

  const { container } = render(
    <HeroUIProvider>
      <ProxyGroupCard
        group={group}
        active={false}
        onOpen={vi.fn()}
        delaying={false}
        currentDelay={120}
        liveCount={1}
        onGroupDelay={vi.fn().mockResolvedValue(undefined)}
      />
    </HeroUIProvider>
  )

  expect(container.querySelector('img[src="us-group-flag.png"]')).toBeTruthy()
  expect(container.querySelector('img[src="us-proxy-flag.png"]')).toBeTruthy()
  expect(container.querySelectorAll('.flag-emoji')).toHaveLength(0)

  fireEvent.error(container.querySelector('img[src="us-proxy-flag.png"]')!)
  expect(container.querySelector('img[src="us-proxy-flag.png"]')).toBeNull()
  expect(container.querySelectorAll('.flag-emoji')).toHaveLength(1)

  fireEvent.error(container.querySelector('img[src="us-group-flag.png"]')!)
  expect(container.querySelector('img[src="us-group-flag.png"]')).toBeNull()
  expect(container.querySelectorAll('.flag-emoji')).toHaveLength(2)
})
