// @vitest-environment jsdom
import { renderHook, waitFor } from '@testing-library/react'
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
