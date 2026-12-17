// @vitest-environment jsdom
import React from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import Sysproxy from './sysproxy'

vi.mock('@heroui/react', () => ({
  Button: ({ children, onPress, isDisabled }: {
    children: React.ReactNode
    onPress?: () => void
    isDisabled?: boolean
  }) => <button disabled={isDisabled} onClick={onPress}>{children}</button>,
  Input: ({ value, onValueChange }: {
    value: string
    onValueChange: (value: string) => void
  }) => <input aria-label="host" value={value} onChange={(e) => onValueChange(e.target.value)} />,
  Tabs: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Tab: () => null
}))

vi.mock('@renderer/components/base/base-page', () => ({
  FLOATING_ACTION_BUTTON_CLASS: '',
  default: ({ children, footer }: { children: React.ReactNode; footer: React.ReactNode }) => (
    <div>{children}{footer}</div>
  )
}))
vi.mock('@renderer/components/base/base-setting-card', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>
}))
vi.mock('@renderer/components/base/base-setting-item', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>
}))
vi.mock('@renderer/components/base/help-tooltip', () => ({ default: () => null }))
vi.mock('@renderer/components/base/app-switch', () => ({ default: () => null }))
vi.mock('@renderer/components/sysproxy/pac-editor-modal', () => ({ default: () => null }))
vi.mock('@renderer/components/sysproxy/bypass-editor-modal', () => ({ default: () => null }))
vi.mock('@renderer/utils/init', () => ({ platform: 'win32' }))
vi.mock('@renderer/api/mihomo', () => ({ triggerSysProxy: vi.fn() }))
vi.mock('@renderer/utils/notify', () => ({ notifyError: vi.fn() }))
vi.mock('@renderer/i18n', () => ({
  useI18n: () => ({ t: (key: string) => key }),
  translate: (key: string) => key
}))
vi.mock('@renderer/hooks/use-app-config', () => ({
  useAppConfig: () => ({
    appConfig: { sysProxy: { enable: false } },
    patchAppConfig: vi.fn()
  })
}))

describe('Sysproxy', () => {
  afterEach(cleanup)

  it('renders default bypass without looping and preserves host edits', () => {
    render(<Sysproxy />)
    fireEvent.change(screen.getByLabelText('host'), { target: { value: 'proxy.local' } })
    expect((screen.getByLabelText('host') as HTMLInputElement).value).toBe('proxy.local')
    expect(screen.getByRole('button', { name: 'common.save' })).toBeTruthy()
    expect((screen.getByRole('button', { name: 'uwp.toolUnavailable' }) as HTMLButtonElement).disabled)
      .toBe(true)
  })
})
