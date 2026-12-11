import React, { ReactNode } from 'react'
import { useRulesStore } from '@renderer/store/use-rules-store'
import { ON, onIpc } from '@renderer/utils/ipc-channels'

interface RulesContextType {
  rules: ControllerRules | undefined
  mutate: () => void
}

const RULE_REFRESH_DEBOUNCE_MS = 150
const RULES_UPDATED_REFRESH_DELAY_MS = 200
const MAX_STARTUP_RETRIES = 10

export const RulesProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const fetchRules = useRulesStore((state) => state.fetchRules)
  const refreshTimerRef = React.useRef<number | null>(null)

  React.useEffect(() => {
    let disposed = false
    let retryCount = 0

    const clearRefreshTimer = (): void => {
      if (refreshTimerRef.current === null) {
        return
      }

      window.clearTimeout(refreshTimerRef.current)
      refreshTimerRef.current = null
    }

    const loadWithRetry = (): void => {
      void fetchRules().then((result) => {
        if (!disposed && result === undefined && retryCount < MAX_STARTUP_RETRIES) {
          retryCount += 1
          clearRefreshTimer()
          refreshTimerRef.current = window.setTimeout(() => {
            refreshTimerRef.current = null
            loadWithRetry()
          }, RULES_UPDATED_REFRESH_DELAY_MS)
        }
      })
    }

    const scheduleRefresh = (delay = RULE_REFRESH_DEBOUNCE_MS): void => {
      clearRefreshTimer()
      refreshTimerRef.current = window.setTimeout(() => {
        refreshTimerRef.current = null
        void fetchRules()
      }, delay)
    }

    loadWithRetry()

    const offRulesUpdated = onIpc(ON.rulesUpdated, () => {
      scheduleRefresh(RULES_UPDATED_REFRESH_DELAY_MS)
    })
    const offCoreStarted = onIpc(ON.coreStarted, () => {
      scheduleRefresh()
    })

    return (): void => {
      disposed = true
      clearRefreshTimer()
      offRulesUpdated()
      offCoreStarted()
    }
  }, [fetchRules])

  return <>{children}</>
}

export const useRules = (): RulesContextType => {
  const rules = useRulesStore((state) => state.rules)
  const fetchRules = useRulesStore((state) => state.fetchRules)

  return {
    rules,
    mutate: () => {
      void fetchRules()
    }
  }
}
