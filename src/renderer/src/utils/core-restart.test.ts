import { beforeEach, expect, it, vi } from 'vitest'
import { applyConfigChange } from './core-restart'

const mocks = vi.hoisted(() => ({
  applyConfig: vi.fn(),
  fetchApp: vi.fn(),
  ensureApp: vi.fn(),
  fetchCore: vi.fn(),
  sync: vi.fn()
}))
vi.mock('@renderer/api/app', () => ({ applyConfig: mocks.applyConfig }))
vi.mock('@renderer/api/mihomo', () => ({
  syncAppliedCoreConfig: mocks.sync,
  isExpectedMihomoUnavailableError: vi.fn(),
  reloadCoreConfig: vi.fn(),
  restartCore: vi.fn()
}))
vi.mock('@renderer/store/use-app-store', () => ({
  useAppStore: {
    getState: () => ({ fetchAppConfig: mocks.fetchApp, ensureAppConfig: mocks.ensureApp })
  }
}))
vi.mock('@renderer/store/use-controled-mihomo-store', () => ({
  useControledMihomoStore: {
    getState: () => ({ fetchControledMihomoConfig: mocks.fetchCore })
  }
}))
vi.mock('./notify', () => ({ notifyError: vi.fn() }))
vi.mock('@renderer/i18n', () => ({ translate: (key: string) => key }))

beforeEach(() => {
  vi.clearAllMocks()
  mocks.fetchApp.mockResolvedValue({ controlDns: true })
  mocks.ensureApp.mockResolvedValue({ hotReloadCoreOnSave: true })
  mocks.fetchCore.mockResolvedValue({ dns: {} })
})

it('sends both patches in one request and updates the controller only after success', async () => {
  mocks.applyConfig.mockResolvedValueOnce({ controller: '127.0.0.1:9090' })
  const change = { app: { controlDns: true }, core: { dns: { ipv6: true } } }
  await applyConfigChange(change)
  expect(mocks.applyConfig).toHaveBeenCalledExactlyOnceWith(change)
  expect(mocks.sync).toHaveBeenCalledExactlyOnceWith({ controller: '127.0.0.1:9090' })
  expect(mocks.fetchApp).toHaveBeenCalledTimes(1)
  expect(mocks.fetchCore).toHaveBeenCalledWith(true)
})

it('reconciles rolled-back config and preserves the original error if refresh also fails', async () => {
  mocks.applyConfig.mockRejectedValueOnce(new Error('apply failed'))
  mocks.fetchApp.mockRejectedValueOnce(new Error('refresh failed'))
  await expect(applyConfigChange({ core: { ipv6: true } })).rejects.toThrow('apply failed')
  expect(mocks.sync).not.toHaveBeenCalled()
  expect(mocks.fetchCore).toHaveBeenCalledWith(true)
})
