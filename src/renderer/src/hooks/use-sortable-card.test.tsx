// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useSortableCard } from './use-sortable-card'

const mocks = vi.hoisted(() => ({
  sortableState: {
    attributes: { role: 'button' },
    listeners: { onPointerDown: vi.fn() },
    setNodeRef: vi.fn(),
    transform: null as { x: number; y: number; scaleX: number; scaleY: number } | null,
    transition: undefined as string | undefined,
    isDragging: false
  }
}))

vi.mock('@dnd-kit/sortable', () => ({
  useSortable: () => mocks.sortableState
}))

describe('useSortableCard', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    mocks.sortableState.isDragging = false
    mocks.sortableState.transform = null
    mocks.sortableState.transition = undefined
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('suppresses press during drag and releases after configured delay', () => {
    const { result, rerender } = renderHook(
      ({ delay }) => useSortableCard({ id: 'item-1', releaseDelayMs: delay }),
      { initialProps: { delay: 120 } }
    )

    expect(result.current.suppressPress).toBe(false)
    expect(result.current.wrapperStyle.zIndex).toBeUndefined()

    mocks.sortableState.isDragging = true
    mocks.sortableState.transform = { x: 16, y: 24, scaleX: 1.2, scaleY: 0.8 }
    rerender({ delay: 120 })

    expect(result.current.suppressPress).toBe(true)
    expect(result.current.wrapperStyle.zIndex).toBe('calc(infinity)')
    expect(result.current.wrapperStyle.transform).toContain('translate3d(16px, 24px, 0)')
    expect(result.current.wrapperStyle.transform).toContain('scaleX(1)')
    expect(result.current.wrapperStyle.transform).toContain('scaleY(1)')

    mocks.sortableState.isDragging = false
    mocks.sortableState.transform = null
    rerender({ delay: 120 })

    expect(result.current.suppressPress).toBe(true)

    act(() => {
      vi.advanceTimersByTime(119)
    })
    expect(result.current.suppressPress).toBe(true)

    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(result.current.suppressPress).toBe(false)
  })
})
