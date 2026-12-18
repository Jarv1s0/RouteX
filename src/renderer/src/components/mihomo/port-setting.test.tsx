// @vitest-environment jsdom
import React from 'react'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import PortSetting from './port-setting'
import { applyConfigChange } from '@renderer/utils/core-restart'

const state = vi.hoisted(() => ({ config: undefined as Partial<MihomoConfig> | undefined }))

vi.mock('@renderer/hooks/use-controled-mihomo-config', () => ({
  useControledMihomoConfig: () => ({ controledMihomoConfig: state.config })
}))
vi.mock('@renderer/hooks/use-app-config', () => ({
  useAppConfig: () => ({ appConfig: {} })
}))
vi.mock('@renderer/utils/core-restart', () => ({ applyConfigChange: vi.fn() }))
vi.mock('@renderer/api/mihomo', () => ({ triggerSysProxy: vi.fn() }))
vi.mock('@renderer/utils/notify', () => ({ notifyError: vi.fn() }))
vi.mock('@renderer/utils/init', () => ({ platform: 'win32' }))
vi.mock('@renderer/i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@renderer/components/base/base-setting-card', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>
}))
vi.mock('@renderer/components/base/base-setting-item', () => ({
  default: ({ title, children }: { title: string; children: React.ReactNode }) => (
    <div data-testid={title}>{children}</div>
  )
}))
vi.mock('@renderer/components/base/sub-panel', () => ({
  SubPanel: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  SubListPanel: ({ children }: { children: React.ReactNode }) => <div>{children}</div>
}))
vi.mock('@renderer/components/base/base-list-editor', () => ({
  default: ({
    items,
    onChange,
    placeholder
  }: {
    items: string[]
    onChange: (items: string[]) => void
    placeholder: string
  }) => (
    <input
      aria-label={placeholder}
      value={items.join(',')}
      onChange={(event) => onChange(event.target.value.split(','))}
    />
  )
}))
vi.mock('@renderer/components/base/app-switch', () => ({ default: () => null }))
vi.mock('@renderer/components/mihomo/interface-modal', () => ({ default: () => null }))
vi.mock('@heroui/react', () => ({
  Button: ({
    children,
    onPress,
    isDisabled
  }: {
    children: React.ReactNode
    onPress: () => void
    isDisabled?: boolean
  }) => (
    <button type="button" onClick={onPress} disabled={isDisabled}>
      {children}
    </button>
  ),
  Input: ({
    value,
    onValueChange,
    onBlur,
    'aria-label': label
  }: {
    value: string
    onValueChange: (value: string) => void
    onBlur: () => void
    'aria-label': string
  }) => (
    <input
      aria-label={label}
      value={value}
      onChange={(event) => onValueChange(event.target.value)}
      onBlur={onBlur}
    />
  )
}))

describe('PortSetting draft synchronization', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    state.config = {
      'mixed-port': 7890,
      'socks-port': 7891,
      authentication: ['user:pass'],
      'skip-auth-prefixes': ['127.0.0.1/32']
    }
    vi.mocked(applyConfigChange).mockImplementation(async ({ core }) => {
      state.config = structuredClone({
        ...state.config,
        'mixed-port': core?.['mixed-port'] ?? state.config?.['mixed-port']
      })
    })
  })
  afterEach(cleanup)

  it('preserves other port and authentication drafts when saving one port', async () => {
    const { rerender } = render(<PortSetting />)
    fireEvent.change(screen.getByLabelText('mihomo.mixedPort'), { target: { value: '8000' } })
    fireEvent.change(screen.getByLabelText('mihomo.socksPort'), { target: { value: '8001' } })
    fireEvent.change(screen.getByLabelText('mihomo.username'), {
      target: { value: 'new:password' }
    })
    fireEvent.click(within(screen.getByTestId('mihomo.mixedPort')).getByRole('button'))
    await waitFor(() =>
      expect(applyConfigChange).toHaveBeenCalledWith({
        core: { 'mixed-port': 8000 },
        restart: true
      })
    )
    rerender(<PortSetting />)

    expect((screen.getByLabelText('mihomo.socksPort') as HTMLInputElement).value).toBe('8001')
    expect((screen.getByLabelText('mihomo.username') as HTMLInputElement).value).toBe(
      'new:password'
    )
    expect(within(screen.getByTestId('mihomo.socksPort')).getByRole('button')).toBeTruthy()
    expect(within(screen.getByTestId('mihomo.mixedPort')).queryByRole('button')).toBeNull()
  })

  it('synchronizes fields that actually changed in the saved configuration', () => {
    const { rerender } = render(<PortSetting />)
    state.config = { ...state.config, 'socks-port': 9001, authentication: ['external:pass'] }
    rerender(<PortSetting />)
    expect((screen.getByLabelText('mihomo.socksPort') as HTMLInputElement).value).toBe('9001')
    expect((screen.getByLabelText('mihomo.username') as HTMLInputElement).value).toBe(
      'external:pass'
    )
  })

  it('loads saved fields when configuration becomes available after mount', () => {
    const loaded = state.config
    state.config = undefined
    const { rerender } = render(<PortSetting />)
    state.config = loaded
    rerender(<PortSetting />)
    expect((screen.getByLabelText('mihomo.socksPort') as HTMLInputElement).value).toBe('7891')
    expect((screen.getByLabelText('mihomo.username') as HTMLInputElement).value).toBe('user:pass')
  })
})
