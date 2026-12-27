// @vitest-environment jsdom
import React from 'react'
import { HeroUIProvider } from '@heroui/react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ProfileSettingModal from './profile-setting-modal'

vi.stubGlobal(
  'ResizeObserver',
  class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
)

const mocks = vi.hoisted(() => ({
  patchAppConfig: vi.fn().mockResolvedValue(undefined),
  getUserAgent: vi.fn().mockResolvedValue('RouteX-Tauri/4.6.0'),
  appConfig: {
    collapseSidebar: false,
    siderWidth: 220,
    profileDisplayDate: 'update' as const,
    userAgent: 'Custom-UA/1.0'
  }
}))

vi.mock('@renderer/i18n', () => ({
  useI18n: () => ({
    t: (key: string, values?: Record<string, string | number>) =>
      values ? `${key}:${JSON.stringify(values)}` : key
  })
}))

vi.mock('@renderer/utils/init', () => ({ platform: 'win32', version: '4.6.0' }))
vi.mock('@renderer/utils/notify', () => ({
  notifyError: vi.fn()
}))
vi.mock('@renderer/api/app', () => ({ getUserAgent: mocks.getUserAgent }))
vi.mock('@renderer/hooks/use-app-config', () => ({
  useAppConfig: () => ({
    appConfig: mocks.appConfig,
    patchAppConfig: mocks.patchAppConfig
  })
}))

function renderModal(): void {
  render(
    <HeroUIProvider>
      <ProfileSettingModal onClose={vi.fn()} />
    </HeroUIProvider>
  )
}

describe('ProfileSettingModal', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.patchAppConfig.mockResolvedValue(undefined)
    mocks.getUserAgent.mockResolvedValue('RouteX-Tauri/4.6.0')
  })

  afterEach(cleanup)

  it('commits UA on blur, supports resetting UA, and omits diffWorkDir and Gist sync', async () => {
    renderModal()

    expect(screen.queryByLabelText('profiles.diffWorkDir')).toBeNull()
    expect(screen.queryByLabelText('profiles.syncGist')).toBeNull()

    const uaInput = screen.getByLabelText('profiles.userAgent') as HTMLInputElement
    expect(uaInput.value).toBe('Custom-UA/1.0')
    fireEvent.change(uaInput, { target: { value: 'New-UA/2.0' } })
    fireEvent.blur(uaInput)
    expect(mocks.patchAppConfig).toHaveBeenCalledWith({ userAgent: 'New-UA/2.0' })

    fireEvent.click(screen.getByRole('button', { name: 'proxies.resetToDefault' }))
    await waitFor(() => expect(mocks.patchAppConfig).toHaveBeenCalledWith({ userAgent: '' }))
  })

  it('saves the original UA when the user changes it back before the first write finishes', async () => {
    let finishSave!: () => void
    mocks.patchAppConfig.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finishSave = resolve
      })
    )
    renderModal()

    const input = screen.getByLabelText('profiles.userAgent')
    fireEvent.change(input, { target: { value: 'New-UA/2.0' } })
    fireEvent.blur(input)
    expect(mocks.patchAppConfig).toHaveBeenCalledWith({ userAgent: 'New-UA/2.0' })

    fireEvent.change(input, { target: { value: 'Custom-UA/1.0' } })
    fireEvent.blur(input)
    expect(mocks.patchAppConfig).toHaveBeenCalledTimes(1)

    finishSave()
    await waitFor(() => {
      expect(mocks.patchAppConfig).toHaveBeenNthCalledWith(2, { userAgent: 'Custom-UA/1.0' })
    })
  })
})
