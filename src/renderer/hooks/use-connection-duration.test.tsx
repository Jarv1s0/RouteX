// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { useConnectionDuration } from './use-connection-duration'

afterEach(() => vi.useRealTimers())

it('refreshes active durations and freezes completed connections', () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-28T10:00:10Z'))
  const hook = renderHook<string, { completedAt?: string }>(
    ({ completedAt }: { completedAt?: string }) =>
      useConnectionDuration('2026-12-28T10:00:00Z', completedAt),
    {
      initialProps: { completedAt: undefined }
    }
  )
  expect(hook.result.current).toBe('00:00:10')
  act(() => vi.advanceTimersByTime(1000))
  expect(hook.result.current).toBe('00:00:11')

  hook.rerender({ completedAt: '2026-12-28T10:00:05Z' })
  act(() => vi.advanceTimersByTime(5000))
  expect(hook.result.current).toBe('00:00:05')

  hook.rerender({ completedAt: undefined })
  expect(hook.result.current).toBe('00:00:16')
  hook.unmount()
  expect(vi.getTimerCount()).toBe(0)
})
