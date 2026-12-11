import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  invokeTyped: vi.fn()
}))

vi.mock('@renderer/utils/ipc-core', () => ({
  C: {
    setNativeTheme: 'setNativeTheme',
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

describe('setNativeTheme deduplication', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.clearAllMocks()
  })

  it('deduplicates repeated calls after success and deduplicates concurrent in-flight calls', async () => {
    let resolvePending!: () => void
    mocks.invokeTyped.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolvePending = resolve
        })
    )

    const { setNativeTheme } = await import('./app')

    const first = setNativeTheme('dark')
    const second = setNativeTheme('dark')
    expect(mocks.invokeTyped).toHaveBeenCalledTimes(1)

    resolvePending()
    await Promise.all([first, second])

    await setNativeTheme('dark')
    expect(mocks.invokeTyped).toHaveBeenCalledTimes(1)

    mocks.invokeTyped.mockResolvedValueOnce(undefined)
    await setNativeTheme('light')
    expect(mocks.invokeTyped).toHaveBeenCalledTimes(2)
    expect(mocks.invokeTyped).toHaveBeenLastCalledWith('setNativeTheme', 'light')
  })

  it('does not cache failed theme switches so subsequent retries run IPC again', async () => {
    mocks.invokeTyped.mockRejectedValueOnce(new Error('ipc failed')).mockResolvedValueOnce(undefined)

    const { setNativeTheme } = await import('./app')

    await expect(setNativeTheme('dark')).rejects.toThrow('ipc failed')
    await setNativeTheme('dark')

    expect(mocks.invokeTyped).toHaveBeenCalledTimes(2)
  })
})
