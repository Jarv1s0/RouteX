// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  toggleSysProxyWithRollback,
  toggleTunMode,
  TunPermissionError
} from './core-toggles'

const mocks = vi.hoisted(() => ({
  applyConfigChange: vi.fn(),
  checkElevateTask: vi.fn(),
  triggerSysProxy: vi.fn(),
  platform: 'win32' as NodeJS.Platform
}))

vi.mock('./core-restart', () => ({
  applyConfigChange: mocks.applyConfigChange
}))

vi.mock('@renderer/api/service', () => ({
  checkElevateTask: mocks.checkElevateTask
}))

vi.mock('@renderer/api/mihomo', () => ({
  triggerSysProxy: mocks.triggerSysProxy
}))

vi.mock('./init', () => ({
  get platform() {
    return mocks.platform
  }
}))

describe('core-toggles', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.platform = 'win32'
    mocks.applyConfigChange.mockResolvedValue(undefined)
    mocks.checkElevateTask.mockResolvedValue(false)
    mocks.triggerSysProxy.mockResolvedValue(undefined)
  })

  it('allows enabling TUN on Windows without elevate task when corePermissionMode is service', async () => {
    await toggleTunMode({
      enable: true,
      corePermissionMode: 'service',
      permissionErrorMessage: 'tray.enableTunFirst',
      isDev: false
    })

    expect(mocks.checkElevateTask).not.toHaveBeenCalled()
    expect(mocks.applyConfigChange).toHaveBeenCalledWith({
      core: { tun: { enable: true }, dns: { enable: true } },
      restart: true
    })
  })

  it('throws TunPermissionError on Windows elevated mode when elevate task is absent', async () => {
    await expect(
      toggleTunMode({
        enable: true,
        corePermissionMode: 'elevated',
        permissionErrorMessage: 'tray.enableTunFirst',
        isDev: false
      })
    ).rejects.toBeInstanceOf(TunPermissionError)

    expect(mocks.checkElevateTask).toHaveBeenCalledTimes(1)
    expect(mocks.applyConfigChange).not.toHaveBeenCalled()
  })

  it('rolls back sysproxy state when persisting appConfig fails', async () => {
    const patchAppConfig = vi.fn().mockRejectedValue(new Error('disk full'))

    await expect(
      toggleSysProxyWithRollback({
        enable: true,
        onlyActiveDevice: true,
        patchAppConfig
      })
    ).rejects.toThrow('disk full')

    expect(mocks.triggerSysProxy).toHaveBeenNthCalledWith(1, true, true)
    expect(mocks.triggerSysProxy).toHaveBeenNthCalledWith(2, false, true)
  })
})
