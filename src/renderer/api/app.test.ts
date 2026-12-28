import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  invokeTyped: vi.fn()
}))

vi.mock('@renderer/utils/ipc-core', () => ({
  C: {
    getAppConfig: 'getAppConfig',
    patchAppConfig: 'patchAppConfig',
    resetAppConfig: 'resetAppConfig'
  },
  invokeTyped: mocks.invokeTyped
}))

vi.mock('@renderer/api/desktop', () => ({
  emitDesktopEvent: vi.fn()
}))

describe('resetAppConfig event decoupling', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.clearAllMocks()
  })

  it('invokes resetAppConfig and dispatches APP_CONFIG_RESET_EVENT when window is available', async () => {
    const dispatchEvent = vi.fn()
    vi.stubGlobal('window', { dispatchEvent })
    mocks.invokeTyped.mockResolvedValueOnce(undefined)

    try {
      const { APP_CONFIG_RESET_EVENT, resetAppConfig } = await import('./app')
      await resetAppConfig()

      expect(mocks.invokeTyped).toHaveBeenCalledWith('resetAppConfig')
      expect(dispatchEvent).toHaveBeenCalledTimes(1)
      expect((dispatchEvent.mock.calls[0][0] as Event).type).toBe(APP_CONFIG_RESET_EVENT)
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
