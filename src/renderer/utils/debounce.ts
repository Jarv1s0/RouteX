export interface DebouncedFunction<Args extends unknown[]> {
  (...args: Args): void
  flush: () => void
  cancel: () => void
}

export default function debounce<This, Args extends unknown[]>(
  func: (this: This, ...args: Args) => void,
  wait: number
): DebouncedFunction<Args> {
  let timeout: ReturnType<typeof setTimeout> | null = null
  let pendingThis: This | undefined
  let pendingArgs: Args | null = null

  const invoke = (): void => {
    if (timeout !== null) {
      clearTimeout(timeout)
      timeout = null
    }
    if (pendingArgs !== null) {
      const args = pendingArgs
      const ctx = pendingThis as This
      pendingArgs = null
      pendingThis = undefined
      func.apply(ctx, args)
    }
  }

  const schedule = (ctx: This, args: Args): void => {
    pendingThis = ctx
    pendingArgs = args
    if (timeout !== null) {
      clearTimeout(timeout)
    }
    timeout = setTimeout(invoke, wait)
  }

  const debounced = function (this: This, ...args: Args): void {
    schedule(this, args)
  } as DebouncedFunction<Args>

  debounced.flush = invoke
  debounced.cancel = (): void => {
    if (timeout !== null) {
      clearTimeout(timeout)
      timeout = null
    }
    pendingArgs = null
    pendingThis = undefined
  }

  return debounced
}
