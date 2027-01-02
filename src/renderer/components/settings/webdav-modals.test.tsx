// @vitest-environment jsdom
import React from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import WebdavConfigModal from './webdav-config-modal'
import WebdavRestoreModal from './webdav-restore-modal'

const mocks = vi.hoisted(() => ({
  patchAppConfig: vi.fn(),
  webdavBackup: vi.fn(),
  listWebdavBackups: vi.fn(),
  webdavRestore: vi.fn(),
  webdavDelete: vi.fn(),
  relaunchApp: vi.fn(),
  notifyError: vi.fn(),
  notifySuccess: vi.fn(),
  appConfig: {
    webdavUrl: 'https://old.example.com',
    webdavUsername: 'alice',
    webdavPassword: 'secret',
    webdavDir: 'routex',
    webdavAutoBackup: false,
    webdavMaxBackups: 10,
    webdavLastBackupAt: undefined as number | undefined,
    webdavLastBackupError: null as string | null,
    webdavBackupPending: false
  }
}))

vi.mock('@heroui/react', () => ({
  ModalBody: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Button: ({
    children,
    onPress,
    isLoading,
    isDisabled,
    isIconOnly: _isIconOnly,
    fullWidth: _fullWidth,
    startContent: _startContent,
    radius: _radius,
    variant: _variant,
    color: _color,
    size: _size,
    ...props
  }: React.ButtonHTMLAttributes<HTMLButtonElement> & {
    onPress?: () => void
    isLoading?: boolean
    isDisabled?: boolean
    isIconOnly?: boolean
    fullWidth?: boolean
    startContent?: React.ReactNode
    radius?: string
    variant?: string
    color?: string
    size?: string
  }) => (
    <button
      type="button"
      disabled={Boolean(isDisabled || isLoading)}
      aria-busy={Boolean(isLoading) || undefined}
      onClick={onPress}
      {...props}
    >
      {children}
    </button>
  ),
  Input: ({
    value,
    onValueChange,
    'aria-label': ariaLabel,
    placeholder
  }: {
    value: string
    onValueChange?: (value: string) => void
    'aria-label'?: string
    placeholder?: string
  }) => (
    <input
      aria-label={ariaLabel}
      placeholder={placeholder}
      value={value}
      onChange={(e) => onValueChange?.(e.target.value)}
    />
  ),
  Tabs: ({
    children,
    selectedKey,
    onSelectionChange,
    'aria-label': ariaLabel
  }: {
    children: React.ReactNode
    selectedKey?: string
    onSelectionChange?: (key: string) => void
    'aria-label'?: string
  }) => (
    <div role="tablist" aria-label={ariaLabel}>
      {/* The HeroUI Tabs mock reads React child keys to emulate selection. */}
      {/* eslint-disable-next-line @eslint-react/no-children-map */}
      {React.Children.map(children, (child) => {
        if (!React.isValidElement<{ title?: React.ReactNode }>(child)) return child
        const rawKey = child.key ?? ''
        const tabKey = String(rawKey).replace(/^\.\$/, '')
        return (
          <button
            key={tabKey}
            type="button"
            role="tab"
            aria-selected={selectedKey === tabKey}
            onClick={() => onSelectionChange?.(tabKey)}
          >
            {child.props.title}
          </button>
        )
      })}
    </div>
  ),
  Tab: () => null
}))

vi.mock('@renderer/components/base/help-tooltip', () => ({
  default: ({ content }: { content: string }) => <span title={content}>?</span>
}))

vi.mock('@renderer/components/base/app-switch', () => ({
  default: ({
    isSelected,
    onValueChange,
    'aria-label': ariaLabel
  }: {
    isSelected?: boolean
    onValueChange?: (value: boolean) => void
    'aria-label'?: string
  }) => (
    <input
      type="checkbox"
      aria-label={ariaLabel}
      checked={Boolean(isSelected)}
      onChange={(e) => onValueChange?.(e.target.checked)}
    />
  )
}))

vi.mock('@renderer/components/base/base-modal', () => ({
  default: ({
    children,
    isOpen = true,
    onClose
  }: {
    children: React.ReactNode | ((onClose: () => void) => React.ReactNode)
    isOpen?: boolean
    onClose: () => void
  }) => (isOpen ? <div>{typeof children === 'function' ? children(onClose) : children}</div> : null),
  BaseModalHeader: ({ title }: { title: string }) => <div>{title}</div>
}))

vi.mock('@renderer/components/base/base-confirm', () => ({
  default: ({
    title,
    description,
    confirmText,
    onConfirm,
    onChange
  }: {
    title: string
    description?: React.ReactNode
    confirmText?: string
    onConfirm?: () => void | Promise<void>
    onChange: (open: boolean) => void
  }) => (
    <div data-testid="confirm-dialog">
      <div>{title}</div>
      <div>{description}</div>
      <button
        type="button"
        onClick={async () => {
          await onConfirm?.()
          onChange(false)
        }}
      >
        {confirmText}
      </button>
    </div>
  )
}))

vi.mock('@renderer/components/base/modal-form-field', () => ({
  default: ({ children, label }: { children: React.ReactNode; label: string }) => (
    <label>
      <span>{label}</span>
      {children}
    </label>
  )
}))

vi.mock('@renderer/components/base/password-input', () => ({
  default: ({
    value,
    onValueChange,
    'aria-label': ariaLabel
  }: {
    value: string
    onValueChange?: (value: string) => void
    'aria-label'?: string
  }) => (
    <input
      type="password"
      aria-label={ariaLabel}
      value={value}
      onChange={(e) => onValueChange?.(e.target.value)}
    />
  )
}))

vi.mock('@renderer/components/base/secondary-modal-footer', () => ({
  default: ({ confirmText, onConfirm }: { confirmText?: string; onConfirm?: () => void }) =>
    confirmText ? (
      <button type="button" onClick={onConfirm}>
        {confirmText}
      </button>
    ) : null
}))

vi.mock('@renderer/components/base/empty-state', () => ({
  default: ({ title }: { title: string }) => <div>{title}</div>
}))

vi.mock('@renderer/hooks/use-app-config', () => ({
  useAppConfig: () => ({
    appConfig: mocks.appConfig,
    patchAppConfig: mocks.patchAppConfig
  })
}))

vi.mock('@renderer/api/webdav', () => ({
  webdavBackup: mocks.webdavBackup,
  listWebdavBackups: mocks.listWebdavBackups,
  webdavRestore: mocks.webdavRestore,
  webdavDelete: mocks.webdavDelete
}))

vi.mock('@renderer/api/app', () => ({
  relaunchApp: mocks.relaunchApp
}))

vi.mock('@renderer/utils/notify', () => ({
  notifyError: mocks.notifyError,
  notifySuccess: mocks.notifySuccess,
  formatErrorMessage: (e: unknown) => String(e)
}))

vi.mock('@renderer/i18n', () => ({
  useI18n: () => ({
    t: (key: string, params?: Record<string, string | number>) => {
      if (params?.filename) return `${key}:${params.filename}`
      if (params?.count !== undefined) return `${key}:${params.count}`
      if (params?.time !== undefined) return `${key}:${params.time}`
      if (params?.error !== undefined) return `${key}:${params.error}`
      return key
    }
  })
}))

describe('WebDAV modals', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    Object.assign(mocks.appConfig, {
      webdavUrl: 'https://old.example.com',
      webdavUsername: 'alice',
      webdavPassword: 'secret',
      webdavDir: 'routex',
      webdavAutoBackup: false,
      webdavMaxBackups: 10,
      webdavLastBackupAt: undefined,
      webdavLastBackupError: null,
      webdavBackupPending: false
    })
    mocks.patchAppConfig.mockResolvedValue(undefined)
    mocks.webdavBackup.mockResolvedValue(undefined)
    mocks.listWebdavBackups.mockResolvedValue([])
    mocks.webdavRestore.mockResolvedValue(undefined)
    mocks.webdavDelete.mockResolvedValue(undefined)
    mocks.relaunchApp.mockResolvedValue(undefined)
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('flushes pending debounced config before starting WebDAV backup', async () => {
    const order: string[] = []
    mocks.patchAppConfig.mockImplementation(async () => {
      order.push('patch')
    })
    mocks.webdavBackup.mockImplementation(async () => {
      order.push('backup')
    })

    render(<WebdavConfigModal isOpen onOpenChange={vi.fn()} />)
    const urlInput = screen.getByLabelText('settings.webdav.url')
    fireEvent.change(urlInput, { target: { value: 'https://new.example.com/dav' } })

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'settings.webdav.backupNow' }))
    })

    expect(mocks.patchAppConfig).toHaveBeenCalledWith({ webdavUrl: 'https://new.example.com/dav' })
    expect(order).toEqual(['patch', 'backup'])
  })

  it('keeps edits made while an earlier config patch is in flight', async () => {
    vi.useFakeTimers()
    let resolveFirstPatch!: () => void
    let resolveSecondPatch!: () => void
    const firstPatch = new Promise<void>((resolve) => {
      resolveFirstPatch = resolve
    })
    const secondPatch = new Promise<void>((resolve) => {
      resolveSecondPatch = resolve
    })
    mocks.patchAppConfig.mockImplementation(async (patch: Partial<AppConfig>) => {
      Object.assign(mocks.appConfig, patch)
    })
    mocks.patchAppConfig.mockImplementationOnce(async (patch: Partial<AppConfig>) => {
      await firstPatch
      Object.assign(mocks.appConfig, patch)
    })
    mocks.patchAppConfig.mockImplementationOnce(async (patch: Partial<AppConfig>) => {
      await secondPatch
      Object.assign(mocks.appConfig, patch)
    })

    const onOpenChange = vi.fn()
    const view = render(<WebdavConfigModal isOpen onOpenChange={onOpenChange} />)
    fireEvent.change(screen.getByLabelText('settings.webdav.url'), {
      target: { value: 'https://new.example.com/dav' }
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500)
    })
    expect(mocks.patchAppConfig).toHaveBeenCalledTimes(1)

    fireEvent.change(screen.getByLabelText('settings.webdav.username'), {
      target: { value: 'new-user' }
    })
    await act(async () => {
      resolveFirstPatch()
      await firstPatch
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(mocks.patchAppConfig).toHaveBeenCalledTimes(2)
    await act(async () => {
      view.rerender(<WebdavConfigModal isOpen onOpenChange={onOpenChange} />)
    })
    expect((screen.getByLabelText('settings.webdav.username') as HTMLInputElement).value).toBe(
      'new-user'
    )

    expect(mocks.patchAppConfig).toHaveBeenNthCalledWith(2, { webdavUsername: 'new-user' })
    await act(async () => {
      resolveSecondPatch()
      await secondPatch
    })
    expect(mocks.appConfig.webdavUsername).toBe('new-user')
  })

  it('requires confirmation before restoring or deleting a backup', async () => {
    render(<WebdavRestoreModal filenames={['backup-1.zip', 'backup-2.zip']} onClose={vi.fn()} />)

    fireEvent.click(screen.getByRole('button', { name: 'backup-1.zip' }))
    expect(mocks.webdavRestore).not.toHaveBeenCalled()
    expect(screen.getByText('settings.webdav.confirmRestoreTitle')).toBeTruthy()

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'settings.webdav.confirmRestoreBtn' }))
    })
    expect(mocks.webdavRestore).toHaveBeenCalledWith('backup-1.zip')
    expect(mocks.relaunchApp).toHaveBeenCalledTimes(1)

    const deleteButtons = screen.getAllByRole('button', { name: 'common.delete' })
    fireEvent.click(deleteButtons[1])
    expect(mocks.webdavDelete).not.toHaveBeenCalled()
    expect(screen.getByText('settings.webdav.confirmDeleteTitle')).toBeTruthy()

    await act(async () => {
      const dialog = screen.getByTestId('confirm-dialog')
      const confirmDeleteBtn = dialog.querySelector('button') as HTMLButtonElement
      fireEvent.click(confirmDeleteBtn)
    })
    await waitFor(() => {
      expect(mocks.webdavDelete).toHaveBeenCalledWith('backup-2.zip')
    })
    expect(screen.queryByRole('button', { name: 'backup-2.zip' })).toBeNull()
  })

  it('waits for an in-flight config save before starting backup', async () => {
    vi.useFakeTimers()
    let finishSave!: () => void
    const saved = new Promise<void>((resolve) => {
      finishSave = resolve
    })
    mocks.patchAppConfig.mockReturnValueOnce(saved)
    render(<WebdavConfigModal isOpen onOpenChange={vi.fn()} />)
    fireEvent.change(screen.getByLabelText('settings.webdav.url'), {
      target: { value: 'https://new.example.com/dav' }
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500)
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'settings.webdav.backupNow' }))
    })
    expect(mocks.webdavBackup).not.toHaveBeenCalled()
    await act(async () => {
      finishSave()
      await saved
    })
    expect(mocks.webdavBackup).toHaveBeenCalledTimes(1)
  })

  it('toggles auto backup and updates retention limit immediately', async () => {
    render(<WebdavConfigModal isOpen onOpenChange={vi.fn()} />)

    const toggle = screen.getByLabelText('settings.webdav.autoBackup') as HTMLInputElement
    expect(toggle.checked).toBe(false)
    expect(screen.queryByLabelText('settings.webdav.maxBackups')).toBeNull()

    await act(async () => {
      fireEvent.click(toggle)
    })
    expect(mocks.patchAppConfig).toHaveBeenCalledWith({ webdavAutoBackup: true })

    const retentionOption = screen.getByRole('tab', {
      name: 'settings.webdav.maxBackupsCount:20'
    })
    await act(async () => {
      fireEvent.click(retentionOption)
    })
    expect(mocks.patchAppConfig).toHaveBeenLastCalledWith({ webdavMaxBackups: 20 })
  })

  it('renders last backup time, pending status, and last error when auto backup is enabled', async () => {
    mocks.appConfig.webdavAutoBackup = true
    mocks.appConfig.webdavLastBackupAt = new Date('2026-12-25T10:30:00Z').getTime()
    mocks.appConfig.webdavBackupPending = true
    const { rerender } = render(<WebdavConfigModal isOpen onOpenChange={vi.fn()} />)

    expect(screen.getByText(/settings\.webdav\.lastBackup:/)).toBeTruthy()
    expect(screen.getByText('settings.webdav.backupPending')).toBeTruthy()

    mocks.appConfig.webdavLastBackupError = '503 Service Unavailable'
    rerender(<WebdavConfigModal isOpen onOpenChange={vi.fn()} />)
    expect(
      screen.getByText('settings.webdav.lastBackupError:503 Service Unavailable')
    ).toBeTruthy()

    const toggle = screen.getByLabelText('settings.webdav.autoBackup') as HTMLInputElement
    await act(async () => {
      fireEvent.click(toggle)
    })
    expect(mocks.patchAppConfig).toHaveBeenLastCalledWith({ webdavAutoBackup: false })
    expect(screen.queryByText('settings.webdav.backupPending')).toBeNull()
    expect(
      screen.queryByText('settings.webdav.lastBackupError:503 Service Unavailable')
    ).toBeNull()
    expect(screen.getByText(/settings\.webdav\.lastBackup:/)).toBeTruthy()
  })

  it('disables restore button while listing backups and prevents duplicate concurrent requests', async () => {
    let resolveList!: (files: string[]) => void
    const listPromise = new Promise<string[]>((resolve) => {
      resolveList = resolve
    })
    mocks.listWebdavBackups.mockReturnValueOnce(listPromise)

    render(<WebdavConfigModal isOpen onOpenChange={vi.fn()} />)

    const restoreBtn = screen.getByRole('button', {
      name: 'settings.webdav.restore'
    }) as HTMLButtonElement
    const backupBtn = screen.getByRole('button', {
      name: 'settings.webdav.backupNow'
    }) as HTMLButtonElement

    fireEvent.click(restoreBtn)
    await waitFor(() => {
      expect(mocks.listWebdavBackups).toHaveBeenCalledTimes(1)
    })
    expect(restoreBtn.disabled).toBe(true)
    expect(backupBtn.disabled).toBe(true)

    fireEvent.click(restoreBtn)
    expect(mocks.listWebdavBackups).toHaveBeenCalledTimes(1)

    await act(async () => {
      resolveList(['routex-2027-01-01.zip'])
      await listPromise
    })

    expect(restoreBtn.disabled).toBe(false)
    expect(backupBtn.disabled).toBe(false)
    expect(screen.getByRole('button', { name: 'routex-2027-01-01.zip' })).toBeTruthy()
  })
})
