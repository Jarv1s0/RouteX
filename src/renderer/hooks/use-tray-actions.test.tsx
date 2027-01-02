// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useTrayActions } from './use-tray-actions'

const mocks = vi.hoisted(() => ({
  patchAppConfig: vi.fn(),
  mutate: vi.fn(),
  triggerSysProxy: vi.fn(),
  applyConfigChange: vi.fn(),
  checkElevateTask: vi.fn(),
  mihomoGroupDelay: vi.fn(),
  mihomoChangeProxy: vi.fn(),
  mihomoCloseAllConnections: vi.fn(),
  notifyError: vi.fn(),
  appConfig: {
    onlyActiveDevice: false,
    autoCloseConnection: true,
    showFloatingWindow: false,
    corePermissionMode: 'service' as 'elevated' | 'service'
  }
}))

vi.mock('./use-app-config', () => ({
  useAppConfig: () => ({
    appConfig: mocks.appConfig,
    patchAppConfig: mocks.patchAppConfig
  }),
  useAppConfigShallowSelector: (selector: (appConfig: typeof mocks.appConfig) => unknown) =>
    selector(mocks.appConfig),
  useAppConfigActions: () => ({
    mutateAppConfig: vi.fn(),
    patchAppConfig: mocks.patchAppConfig
  })
}))

vi.mock('./use-controled-mihomo-config', () => ({
  useControledMihomoConfig: () => ({
    controledMihomoConfig: { mode: 'rule' }
  }),
  useControledMihomoConfigSelector: (selector: (config: { mode: string }) => unknown) =>
    selector({ mode: 'rule' })
}))

vi.mock('./use-groups', () => ({
  useGroups: () => ({
    mutate: mocks.mutate
  })
}))

vi.mock('@renderer/api/mihomo', () => ({
  mihomoChangeProxy: mocks.mihomoChangeProxy,
  mihomoCloseAllConnections: mocks.mihomoCloseAllConnections,
  mihomoGroupDelay: mocks.mihomoGroupDelay,
  patchControledMihomoConfig: vi.fn(),
  triggerSysProxy: mocks.triggerSysProxy
}))

vi.mock('@renderer/api/service', () => ({
  checkElevateTask: mocks.checkElevateTask
}))

vi.mock('@renderer/api/app', () => ({
  quitApp: vi.fn()
}))

vi.mock('@renderer/api/window', () => ({
  closeFloatingWindow: vi.fn(),
  showFloatingWindow: vi.fn(),
  triggerMainWindow: vi.fn()
}))

vi.mock('@renderer/utils/core-restart', () => ({
  applyConfigChange: mocks.applyConfigChange
}))

vi.mock('@renderer/utils/init', () => ({
  platform: 'win32'
}))

vi.mock('@renderer/utils/ipc-channels', () => ({
  SEND: { customTrayClose: 'customTrayClose' },
  sendIpc: vi.fn()
}))

vi.mock('@renderer/utils/notify', () => ({
  notifyError: mocks.notifyError
}))

vi.mock('@renderer/i18n', () => ({
  useI18n: () => ({ t: (key: string) => key })
}))

describe('useTrayActions', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.appConfig.corePermissionMode = 'service'
    mocks.triggerSysProxy.mockResolvedValue(undefined)
    mocks.applyConfigChange.mockResolvedValue(undefined)
    mocks.patchAppConfig.mockResolvedValue(undefined)
    mocks.checkElevateTask.mockResolvedValue(false)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
  })

  it('uses notifyError instead of alert and rolls back sysproxy on persistence failure', async () => {
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {})
    const persistError = new Error('save failed')
    mocks.patchAppConfig.mockRejectedValueOnce(persistError)

    const { result } = renderHook(() => useTrayActions())
    await act(async () => {
      await result.current.handleToggleSysProxy(true)
    })

    expect(alertSpy).not.toHaveBeenCalled()
    expect(mocks.triggerSysProxy).toHaveBeenNthCalledWith(1, true, false)
    expect(mocks.triggerSysProxy).toHaveBeenNthCalledWith(2, false, false)
    expect(mocks.notifyError).toHaveBeenCalledWith(persistError)
  })

  it('allows TUN toggle in service mode on win32 without calling checkElevateTask', async () => {
    vi.stubEnv('DEV', false)
    const { result } = renderHook(() => useTrayActions())
    await act(async () => {
      await result.current.handleToggleTun(true)
    })

    expect(mocks.checkElevateTask).not.toHaveBeenCalled()
    expect(mocks.applyConfigChange).toHaveBeenCalledWith({
      core: { tun: { enable: true }, dns: { enable: true } },
      restart: true
    })
  })

  it('surfaces errors via notifyError on delay test and proxy switch failures', async () => {
    const delayErr = new Error('timeout')
    const switchErr = new Error('selector rejected')
    mocks.mihomoGroupDelay.mockRejectedValueOnce(delayErr)
    mocks.mihomoChangeProxy.mockRejectedValueOnce(switchErr)

    const { result } = renderHook(() => useTrayActions())
    await act(async () => {
      await result.current.handleTestDelay('Proxy')
      await result.current.handleSelectProxy('Proxy', 'NodeA')
    })

    expect(mocks.notifyError).toHaveBeenNthCalledWith(1, delayErr)
    expect(mocks.notifyError).toHaveBeenNthCalledWith(2, switchErr)
  })
})
