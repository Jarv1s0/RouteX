// @vitest-environment jsdom
import React from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import UpdaterModal from './updater-modal'
import { openExternalUrl } from '@renderer/api/app'

vi.mock('@heroui/react', () => ({
  ModalHeader: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  ModalBody: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Progress: ({ value }: { value: number }) => <progress value={value} max={100} />,
  Button: ({
    children,
    onPress,
    ...props
  }: React.ButtonHTMLAttributes<HTMLButtonElement> & {
    onPress?: () => void
  }) => (
    <button type="button" onClick={onPress} {...props}>
      {children}
    </button>
  )
}))

vi.mock('@renderer/components/base/base-modal', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>
}))

vi.mock('@renderer/components/base/secondary-modal-footer', () => ({
  SECONDARY_MODAL_ACTION_CLASSNAMES: { cancel: 'cancel', confirm: 'confirm' },
  default: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>
}))

vi.mock('./release-notes-markdown', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>
}))

vi.mock('@renderer/api/app', () => ({
  downloadAndInstallUpdate: vi.fn(),
  openExternalUrl: vi.fn().mockResolvedValue(undefined)
}))

vi.mock('@renderer/utils/notify', () => ({
  notifyError: vi.fn()
}))

vi.mock('@renderer/i18n', () => ({
  useI18n: () => ({ t: (key: string) => key })
}))

describe('UpdaterModal', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(cleanup)

  it('allows backgrounding download instead of calling unsupported abort during download', () => {
    const onClose = vi.fn()
    const onCancel = vi.fn()
    render(
      <UpdaterModal
        version="4.7.1"
        releaseNotes="notes"
        updateStatus={{ downloading: true, progress: 42 }}
        onClose={onClose}
        onCancel={onCancel}
      />
    )

    expect(screen.getByText('updater.cancelUnavailable')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'updater.backgroundDownload' }))

    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onCancel).not.toHaveBeenCalled()
  })

  it('opens release links via openExternalUrl instead of window.open', () => {
    const windowOpenSpy = vi.spyOn(window, 'open').mockImplementation(() => null)

    const { rerender } = render(
      <UpdaterModal version="4.7.1" releaseNotes="notes" onClose={vi.fn()} />
    )
    fireEvent.click(screen.getByRole('button', { name: 'updater.openDownload' }))
    expect(openExternalUrl).toHaveBeenCalledWith(
      'https://github.com/Jarv1s0/RouteX/releases/tag/v4.7.1'
    )

    rerender(
      <UpdaterModal version="4.7.1-autobuild.1" releaseNotes="notes" onClose={vi.fn()} />
    )
    fireEvent.click(screen.getByRole('button', { name: 'updater.openDownload' }))
    expect(openExternalUrl).toHaveBeenCalledWith(
      'https://github.com/Jarv1s0/RouteX/releases/tag/autobuild-main'
    )
    expect(windowOpenSpy).not.toHaveBeenCalled()

    windowOpenSpy.mockRestore()
  })
})
