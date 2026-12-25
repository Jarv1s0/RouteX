// @vitest-environment jsdom
import React from 'react'
import { HeroUIProvider } from '@heroui/react'
import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ProxyItem from './proxy-item'

vi.mock('@renderer/i18n', () => ({
  useI18n: () => ({ t: (key: string) => key })
}))
vi.mock('@renderer/api/mihomo', () => ({ mihomoUnfixedProxy: vi.fn() }))
vi.mock('@renderer/store/use-app-store', () => ({
  useAppStore: (selector: (state: { appConfig: undefined }) => unknown) =>
    selector({ appConfig: undefined })
}))

afterEach(cleanup)

function renderNode(name: string, current?: string, icon?: string) {
  const proxy = {
    name,
    icon,
    type: current ? 'URLTest' : 'VLESS',
    history: [],
    ...(current ? { now: current, all: [current] } : {})
  } as unknown as ControllerProxiesDetail | ControllerGroupDetail

  return render(
    <HeroUIProvider>
      <ProxyItem
        proxy={proxy}
        group={{ name: 'ALL', now: name, all: [proxy] } as ControllerMixedGroup}
        proxyDisplayLayout="double"
        delayVersion="test"
        selected={false}
        mutateProxies={vi.fn()}
        onProxyDelay={vi.fn().mockResolvedValue(undefined)}
        onSelect={vi.fn()}
      />
    </HeroUIProvider>
  )
}

describe('node card flags', () => {
  it.each([
    ['香港', '🇭🇰 香港•电信01', ['🇭🇰']],
    ['美国', '🇺🇸 美国-Texas', ['🇺🇸']],
    ['ALL', '🇺🇸 美国-Texas', ['🇺🇸']],
    ['Custom group', '🇯🇵 日本01', ['🇯🇵']],
    ['台湾', '🇭🇰 香港01', ['🇹🇼', '🇭🇰']],
    ['🇹🇼 台湾', '🇨🇳 台湾•电信01', ['🇹🇼', '🇨🇳']]
  ])('keeps meaningful flags for %s → %s', (name, current, flags) => {
    const { container } = renderNode(name, current)
    expect([...container.querySelectorAll('.flag-emoji')].map((el) => el.textContent)).toEqual(
      flags
    )
  })

  it('preserves the country flag for an ordinary node', () => {
    const { container } = renderNode('🇺🇸 美国-Texas')
    expect(container.querySelector('.flag-emoji')?.textContent).toBe('🇺🇸')
  })

  it('keeps a custom group icon and the node country when the group has no country', () => {
    const { container } = renderNode('ALL', '🇺🇸 美国-Texas', 'all-icon.png')
    expect(container.querySelector('img[src="all-icon.png"]')).toBeTruthy()
    expect(container.querySelector('.flag-emoji')?.textContent).toBe('🇺🇸')
  })

  it('preserves a country group icon and falls back to one flag when it fails', () => {
    const { container } = renderNode('美国', '🇺🇸 美国-Texas', 'us-icon.png')
    const icon = container.querySelector('img[src="us-icon.png"]')!
    expect(icon).toBeTruthy()
    expect(container.querySelectorAll('.flag-emoji')).toHaveLength(0)

    fireEvent.error(icon)
    expect(container.querySelector('.flag-emoji')?.textContent).toBe('🇺🇸')
    expect(container.querySelectorAll('.flag-emoji')).toHaveLength(1)
  })
})
