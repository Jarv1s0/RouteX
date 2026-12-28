// @vitest-environment jsdom
import React from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ProfileTabContent } from './profile-tab-content'
import { notifyError } from '@renderer/utils/notify'

const mocks = vi.hoisted(() => ({
  addProfileItem: vi.fn(),
  profileConfig: {
    current: 'p1',
    actives: ['p1'],
    items: [
      { id: 'p1', name: 'Primary', type: 'remote', url: 'https://example.com/1.yaml' },
      { id: 'p2', name: 'Secondary', type: 'remote', url: 'https://example.com/2.yaml' }
    ]
  }
}))

vi.mock('@heroui/react', () => ({
  Button: ({
    children,
    onPress,
    isLoading,
    isDisabled,
    isIconOnly: _isIconOnly,
    ...props
  }: React.ButtonHTMLAttributes<HTMLButtonElement> & {
    onPress?: () => void
    isLoading?: boolean
    isDisabled?: boolean
    isIconOnly?: boolean
  }) => (
    <button
      type="button"
      data-loading={String(Boolean(isLoading))}
      disabled={isDisabled}
      onClick={onPress}
      {...props}
    >
      {children}
    </button>
  ),
  Checkbox: ({
    children,
    isSelected,
    onValueChange
  }: {
    children?: React.ReactNode
    isSelected?: boolean
    onValueChange?: (checked: boolean) => void
  }) => (
    <label>
      <input
        type="checkbox"
        checked={Boolean(isSelected)}
        onChange={(event) => onValueChange?.(event.target.checked)}
      />
      {children}
    </label>
  ),
  Dropdown: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DropdownTrigger: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DropdownMenu: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DropdownItem: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Input: ({
    value,
    onValueChange,
    onKeyUp,
    placeholder,
    endContent
  }: {
    value?: string
    onValueChange?: (val: string) => void
    onKeyUp?: React.KeyboardEventHandler<HTMLInputElement>
    placeholder?: string
    endContent?: React.ReactNode
  }) => (
    <div>
      <input
        aria-label={placeholder}
        placeholder={placeholder}
        value={value ?? ''}
        onChange={(event) => onValueChange?.(event.target.value)}
        onKeyUp={onKeyUp}
      />
      {endContent}
    </div>
  )
}))

vi.mock('@dnd-kit/core', () => ({
  DndContext: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  closestCenter: vi.fn(),
  PointerSensor: vi.fn(),
  useSensor: vi.fn(),
  useSensors: () => []
}))

vi.mock('@dnd-kit/sortable', () => ({
  SortableContext: ({ children }: { children: React.ReactNode }) => <div>{children}</div>
}))

vi.mock('@renderer/components/base/empty-state', () => ({ default: () => null }))
vi.mock('@renderer/components/profiles/profile-item', () => ({ default: () => null }))
vi.mock('@renderer/components/profiles/edit-info-modal', () => ({ default: () => null }))
vi.mock('@renderer/components/resources/geo-download-progress', () => ({ default: () => null }))
vi.mock('@renderer/api/mihomo', () => ({ cancelGeoDataDownload: vi.fn() }))
vi.mock('@renderer/api/file', () => ({ getFilePath: vi.fn(), readTextFile: vi.fn() }))
vi.mock('@renderer/api/profile', () => ({ updateProfileItem: vi.fn() }))
vi.mock('@renderer/utils/ipc-channels', () => ({
  ON: { geoDataDownloadStatus: 'geoDataDownloadStatus' },
  onIpc: () => () => {}
}))
vi.mock('@renderer/utils/notify', () => ({ notifyError: vi.fn() }))
vi.mock('@renderer/hooks/use-file-drop-import', () => ({
  useFileDropImport: () => ({ containerRef: { current: null }, fileOver: false })
}))
vi.mock('@renderer/i18n', () => ({
  useI18n: () => ({ t: (key: string) => key })
}))
vi.mock('@renderer/hooks/use-profile-config', () => ({
  useProfileConfig: () => ({
    profileConfig: mocks.profileConfig,
    setProfileConfig: vi.fn(),
    addProfileItem: mocks.addProfileItem,
    updateProfileItem: vi.fn(),
    removeProfileItem: vi.fn(),
    changeCurrentProfile: vi.fn(),
    setActiveProfiles: vi.fn(),
    mutateProfileConfig: vi.fn()
  })
}))

describe('ProfileTabContent', () => {
  let toolbar: HTMLDivElement

  beforeEach(() => {
    vi.clearAllMocks()
    toolbar = document.createElement('div')
    document.body.appendChild(toolbar)
  })

  afterEach(() => {
    cleanup()
    toolbar.remove()
  })

  it('uses latest useProxy state when pressing Enter in the import URL input', async () => {
    mocks.addProfileItem.mockResolvedValue(true)
    render(<ProfileTabContent toolbarContainer={toolbar} />)

    const input = screen.getByPlaceholderText('page.profiles.importRemote')
    fireEvent.change(input, { target: { value: 'https://sub.example.com/clash.yaml' } })
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.keyUp(input, { key: 'Enter' })

    await waitFor(() => {
      expect(mocks.addProfileItem).toHaveBeenCalledWith({
        name: '',
        type: 'remote',
        url: 'https://sub.example.com/clash.yaml',
        useProxy: true,
        autoUpdate: true
      })
    })
  })

  it('clears updating state and reports error when update-all fails midway', async () => {
    const error = new Error('network down')
    mocks.addProfileItem.mockRejectedValueOnce(error)
    render(<ProfileTabContent toolbarContainer={toolbar} />)

    const updateAllBtn = screen.getByRole('button', { name: 'page.profiles.updateAllProfiles' })
    fireEvent.click(updateAllBtn)

    await waitFor(() => {
      expect(mocks.addProfileItem).toHaveBeenCalledTimes(1)
      expect(notifyError).toHaveBeenCalledWith(error)
      expect(updateAllBtn.getAttribute('data-loading')).toBe('false')
    })
  })
})
