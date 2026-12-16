// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useCopyFeedback } from './use-copy-feedback'

const mocks = vi.hoisted(() => ({
  notifyError: vi.fn()
}))

vi.mock('@renderer/utils/notify', () => ({
  notifyError: mocks.notifyError
}))

describe('useCopyFeedback', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('sets copiedKey on success and resets automatically after timeout', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.assign(navigator, { clipboard: { writeText } })
    const onSuccess = vi.fn()

    const { result, unmount } = renderHook(() =>
      useCopyFeedback<'ip' | 'all'>({ timeoutMs: 1200, onSuccess })
    )

    await act(async () => {
      await expect(result.current.copy('1.1.1.1', 'ip')).resolves.toBe(true)
    })

    expect(writeText).toHaveBeenCalledWith('1.1.1.1')
    expect(onSuccess).toHaveBeenCalledWith('ip')
    expect(result.current.isCopied('ip')).toBe(true)
    expect(result.current.isCopied('all')).toBe(false)

    act(() => {
      vi.advanceTimersByTime(1200)
    })

    expect(result.current.isCopied('ip')).toBe(false)

    await act(async () => {
      await result.current.copy('info', 'all')
    })
    expect(result.current.isCopied('all')).toBe(true)
    unmount()
  })

  it('reports clipboard failure via notifyError without marking copied', async () => {
    const error = new Error('denied')
    Object.assign(navigator, { clipboard: { writeText: vi.fn().mockRejectedValue(error) } })

    const { result } = renderHook(() => useCopyFeedback())

    await act(async () => {
      await expect(result.current.copy('secret')).resolves.toBe(false)
    })

    expect(mocks.notifyError).toHaveBeenCalledWith(error)
    expect(result.current.isCopied()).toBe(false)

    Object.assign(navigator, { clipboard: undefined })
    await act(async () => {
      await expect(result.current.copy('secret')).resolves.toBe(false)
    })
    expect(mocks.notifyError).toHaveBeenLastCalledWith(expect.any(TypeError))
  })
})
