import { useEffect } from 'react'
import { onIpc } from '@renderer/utils/ipc-channels'
import type { IpcOnChannel } from '../../../shared/ipc'

const MAX_CONFIG_RETRIES = 5
const CONFIG_RETRY_DELAY_MS = 1000

export function useConfigSubscription<T>(
  channel: IpcOnChannel,
  fetchConfig: (force?: boolean) => Promise<T | undefined>
): void {
  useEffect(() => {
    let disposed = false
    let generation = 0
    let retryTimer: ReturnType<typeof setTimeout> | undefined

    const clearRetry = (): void => {
      clearTimeout(retryTimer)
      retryTimer = undefined
    }

    const load = async (requestGeneration: number, retryCount: number): Promise<void> => {
      const result = await fetchConfig(true)
      if (disposed || requestGeneration !== generation) return

      if (result === undefined && retryCount < MAX_CONFIG_RETRIES) {
        retryTimer = setTimeout(
          () => {
            retryTimer = undefined
            void load(requestGeneration, retryCount + 1)
          },
          CONFIG_RETRY_DELAY_MS * 2 ** retryCount
        )
      }
    }

    const refresh = (): void => {
      clearRetry()
      void load(++generation, 0)
    }

    const unsubscribe = onIpc(channel, refresh)
    refresh()

    return () => {
      disposed = true
      clearRetry()
      unsubscribe()
    }
  }, [channel, fetchConfig])
}
