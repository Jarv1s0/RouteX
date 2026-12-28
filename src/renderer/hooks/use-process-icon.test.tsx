// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useProcessIcon } from './use-process-icon'
import { getIconDataURL } from '@renderer/api/resource'

vi.mock('@renderer/api/resource', () => ({
  getAppName: vi.fn(),
  getIconDataURL: vi.fn(),
  getIconDataURLs: vi.fn()
}))

describe('useProcessIcon', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('ignores an old icon request after switching to another process', async () => {
    let resolveFirst!: (icon: string) => void
    let resolveSecond!: (icon: string) => void
    vi.mocked(getIconDataURL)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirst = resolve
          })
      )
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveSecond = resolve
          })
      )
    const hook = renderHook(({ path }) => useProcessIcon('browser.exe', path), {
      initialProps: { path: 'C:\\Apps\\icon-race-first.exe' }
    })

    hook.rerender({ path: 'C:\\Apps\\icon-race-second.exe' })
    expect(hook.result.current.processIconUrl).toBe('')
    await act(async () => {
      resolveFirst('FIRST')
    })
    expect(hook.result.current.processIconUrl).toBe('')

    await act(async () => {
      resolveSecond('SECOND')
    })
    expect(hook.result.current.processIconUrl).toBe('data:image/png;base64,SECOND')
    hook.rerender({ path: '' })
    expect(hook.result.current.processIconUrl).toBe('')
    hook.unmount()
  })

  it('fetches once, normalizes into shared memory cache, and reuses cached icon without IPC', async () => {
    vi.mocked(getIconDataURL).mockResolvedValueOnce('AAAA')
    const appPath = 'C:\\Apps\\cached-browser-test.exe'

    const first = renderHook(() => useProcessIcon('browser.exe', appPath))
    await waitFor(() => {
      expect(first.result.current.processIconUrl).toBe('data:image/png;base64,AAAA')
    })
    expect(getIconDataURL).toHaveBeenCalledTimes(1)
    first.unmount()

    const second = renderHook(() => useProcessIcon('browser.exe', appPath))
    expect(second.result.current.processIconUrl).toBe('data:image/png;base64,AAAA')
    expect(getIconDataURL).toHaveBeenCalledTimes(1)
    second.unmount()
  })
})
