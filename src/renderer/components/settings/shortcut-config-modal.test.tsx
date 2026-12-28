// @vitest-environment jsdom
import React from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ShortcutConfigModal from './shortcut-config-modal'
import { registerShortcut } from '@renderer/api/app'
import { notifyError } from '@renderer/utils/notify'

const mocks = vi.hoisted(() => ({
  patchAppConfig: vi.fn().mockResolvedValue(undefined)
}))

vi.mock('@heroui/react', () => ({
  ModalBody: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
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
    <button type="button" disabled={isDisabled} onClick={onPress} {...props}>
      {children}
    </button>
  )
}))

vi.mock('@renderer/components/base/base-modal', () => ({
  BaseModalHeader: ({ title }: { title: string }) => <div>{title}</div>,
  default: ({
    isOpen,
    children
  }: {
    isOpen?: boolean
    children: React.ReactNode | ((onClose: () => void) => React.ReactNode)
  }) => (isOpen ? <div>{typeof children === 'function' ? children(vi.fn()) : children}</div> : null)
}))

vi.mock('@renderer/components/base/secondary-modal-footer', () => ({
  default: () => null
}))

vi.mock('@renderer/components/base/modal-setting-section', () => ({
  MODAL_SETTING_BODY_CLASSNAME: '',
  ModalSettingSection: ({ children }: { children: React.ReactNode }) => <div>{children}</div>
}))

vi.mock('@renderer/hooks/use-app-config', () => ({
  useAppConfig: () => ({
    appConfig: {},
    patchAppConfig: mocks.patchAppConfig
  })
}))

vi.mock('@renderer/api/app', () => ({
  registerShortcut: vi.fn()
}))

vi.mock('@renderer/utils/ipc-channels', () => ({
  SEND: { updateTrayMenu: 'updateTrayMenu' },
  sendIpc: vi.fn()
}))

vi.mock('@renderer/utils/init', () => ({ platform: 'win32' }))
vi.mock('@renderer/utils/notify', () => ({ notifyError: vi.fn() }))
vi.mock('@renderer/i18n', () => ({
  useI18n: () => ({ t: (key: string) => key })
}))

describe('ShortcutConfigModal', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(cleanup)

  it('notifies user when shortcut registration returns false (conflict or invalid)', async () => {
    vi.mocked(registerShortcut).mockResolvedValueOnce(false)
    render(<ShortcutConfigModal isOpen={true} onOpenChange={vi.fn()} />)

    const slot = screen.getByRole('button', { name: 'settings.shortcut.toggleWindow' })
    fireEvent.keyDown(slot, { code: 'KeyK', key: 'k', ctrlKey: true, shiftKey: true })

    fireEvent.click(screen.getByRole('button', { name: 'common.save' }))

    await waitFor(() => {
      expect(registerShortcut).toHaveBeenCalledWith('', 'Ctrl+Shift+K', 'showWindowShortcut')
      expect(notifyError).toHaveBeenCalledWith('settings.shortcut.registerFailed')
    })
    expect(mocks.patchAppConfig).not.toHaveBeenCalled()
  })
})
