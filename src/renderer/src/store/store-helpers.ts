import { notifyError } from '@renderer/utils/notify'

export function createLatestFetcher<T>(fetcher: (force?: boolean) => Promise<T>): {
  run: (force?: boolean, onSuccess?: (value: T) => void) => Promise<T | undefined>
} {
  let pending: Promise<T | undefined> | null = null
  let requestId = 0

  return {
    run: async (force = false, onSuccess?: (value: T) => void): Promise<T | undefined> => {
      if (!force && pending) {
        return await pending
      }

      const currentRequestId = ++requestId
      const request = fetcher(force)
        .then((value) => {
          if (currentRequestId === requestId) {
            onSuccess?.(value)
          }
          return value
        })
        .catch((error): undefined => {
          console.error('Failed to fetch state', error)
          return undefined
        })
        .finally(() => {
          if (pending === request) {
            pending = null
          }
        })

      pending = request
      return await request
    }
  }
}

export async function runConfigMutation(
  action: () => Promise<void>,
  options: {
    errorTitle: string
    onAfter?: () => void | Promise<void>
  }
): Promise<boolean> {
  try {
    await action()
    return true
  } catch (error) {
    notifyError(error, { title: options.errorTitle })
    return false
  } finally {
    await options.onAfter?.()
  }
}
