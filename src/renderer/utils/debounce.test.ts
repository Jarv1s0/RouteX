import { afterEach, describe, expect, it, vi } from 'vitest'
import debounce from './debounce'

describe('debounce', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('supports flush() and cancel() with latest pending arguments', () => {
    vi.useFakeTimers()
    const spy = vi.fn()
    const fn = debounce(spy, 500)

    fn('first')
    fn('second')
    expect(spy).not.toHaveBeenCalled()

    fn.flush()
    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy).toHaveBeenCalledWith('second')

    vi.advanceTimersByTime(600)
    expect(spy).toHaveBeenCalledTimes(1)

    fn('third')
    fn.cancel()
    vi.advanceTimersByTime(600)
    expect(spy).toHaveBeenCalledTimes(1)
  })
})
