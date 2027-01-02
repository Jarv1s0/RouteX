// @vitest-environment jsdom
import React from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import TrayMenuApp from './TrayMenuApp'

const mocks = vi.hoisted(() => ({
  handleClose: vi.fn(),
  handleRefresh: vi.fn(),
  handleShowMainWindow: vi.fn(),
  handleToggleFloating: vi.fn(),
  handleToggleSysProxy: vi.fn(),
  handleToggleTun: vi.fn(),
  handleChangeMode: vi.fn(),
  handleQuitApp: vi.fn(),
  handleTestDelay: vi.fn(),
  handleSelectProxy: vi.fn()
}))

vi.mock('@heroui/react', () => ({
  Accordion: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  AccordionItem: ({
    title,
    children
  }: {
    title: React.ReactNode
    children: React.ReactNode
  }) => (
    <div>
      <div>{title}</div>
      <div>{children}</div>
    </div>
  ),
  Button: ({
    children,
    onPress,
    isIconOnly: _isIconOnly,
    isLoading: _isLoading,
    isDisabled,
    ...props
  }: React.ButtonHTMLAttributes<HTMLButtonElement> & {
    onPress?: () => void
    isIconOnly?: boolean
    isLoading?: boolean
    isDisabled?: boolean
  }) => (
    <button type="button" onClick={onPress} disabled={isDisabled} {...props}>
      {children}
    </button>
  ),
  Chip: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
  ScrollShadow: ({ children }: { children: React.ReactNode }) => <div>{children}</div>
}))

vi.mock('@renderer/components/base/app-switch', () => ({
  default: ({
    isSelected,
    isDisabled,
    onValueChange,
    size: _size,
    'aria-label': ariaLabel
  }: {
    isSelected?: boolean
    isDisabled?: boolean
    onValueChange?: (value: boolean) => void
    size?: string
    'aria-label'?: string
  }) => (
    <input
      type="checkbox"
      role="switch"
      aria-label={ariaLabel}
      checked={Boolean(isSelected)}
      disabled={isDisabled}
      onChange={(event) => onValueChange?.(event.target.checked)}
    />
  )
}))

vi.mock('@renderer/components/base/empty-state', () => ({
  default: ({ title }: { title: string }) => <div>{title}</div>
}))

vi.mock('./hooks/use-app-config', () => ({
  useAppConfig: () => ({ appConfig: { sysProxy: { enable: true } } }),
  useAppConfigShallowSelector: (
    selector: (appConfig: { sysProxy: { enable: boolean } }) => unknown
  ) => selector({ sysProxy: { enable: true } })
}))

vi.mock('./hooks/use-controled-mihomo-config', () => ({
  useControledMihomoConfig: () => ({ controledMihomoConfig: { tun: { enable: false }, mode: 'rule' } }),
  useControledMihomoConfigShallowSelector: (
    selector: (config: { tun: { enable: boolean }; mode: string }) => unknown
  ) => selector({ tun: { enable: false }, mode: 'rule' })
}))

vi.mock('./hooks/use-groups', () => ({
  useGroups: () => ({
    groups: [
      {
        name: 'Proxy',
        type: 'Selector',
        now: 'HK-01',
        testUrl: 'https://cp.cloudflare.com/generate_204',
        all: [
          { name: 'HK-01', type: 'Shadowsocks', history: [{ delay: 42 }] },
          { name: 'JP-02', type: 'Shadowsocks', history: [{ delay: 88 }] }
        ]
      }
    ]
  })
}))

vi.mock('./api/mihomo', () => ({
  subscribeDesktopTraffic: () => () => {}
}))

vi.mock('./i18n', () => ({
  useI18n: () => ({ t: (key: string) => key })
}))

vi.mock('./hooks/use-tray-actions', () => ({
  useTrayActions: () => ({
    busyAction: null,
    testingGroup: null,
    showFloating: false,
    ...mocks
  })
}))

describe('TrayMenuApp', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(cleanup)

  it('exposes accessible labels on icon buttons/switches and supports keyboard proxy selection', () => {
    render(<TrayMenuApp />)

    fireEvent.click(screen.getByRole('button', { name: 'common.refresh' }))
    expect(mocks.handleRefresh).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: 'common.close' }))
    expect(mocks.handleClose).toHaveBeenCalledTimes(1)

    expect(screen.getByRole('switch', { name: 'sidebar.sysProxy' })).toBeTruthy()
    expect(screen.getByRole('switch', { name: 'sidebar.tun' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'proxies.testGroup' }))
    expect(mocks.handleTestDelay).toHaveBeenCalledWith(
      'Proxy',
      'https://cp.cloudflare.com/generate_204'
    )

    const nodeOption = screen.getByText('JP-02').closest('[role="button"]') as HTMLElement
    fireEvent.keyDown(nodeOption, { key: 'Enter' })
    fireEvent.keyDown(nodeOption, { key: ' ' })
    expect(mocks.handleSelectProxy).toHaveBeenCalledTimes(2)
    expect(mocks.handleSelectProxy).toHaveBeenCalledWith('Proxy', 'JP-02')
  })
})
