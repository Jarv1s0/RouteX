import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react'
import useSWR from 'swr'
import { ON, onIpc } from '@renderer/utils/ipc-channels'
import {
  getRuntimeConfig,
  isExpectedMihomoUnavailableError,
  mihomoRuleProviders,
  mihomoUpdateRuleProviders,
  RULE_PROVIDER_UPDATED_EVENT,
  RULE_USAGE_CHANGED_EVENT
} from '@renderer/api/mihomo'
import { scheduleIdleTask } from '@renderer/utils/idle-task'
import { useI18n } from '@renderer/i18n'
import { notifyError } from '@renderer/utils/notify'
import { useRulesStore } from '@renderer/store/use-rules-store'
import { GLOBAL_QUICK_RULES_PROFILE_ID, getQuickRules } from '@renderer/api/quick-rules'
import {
  type CachedRuleCardCounts,
  hasSameRuleCardCounts,
  isValidRuleCardCounts,
  readCachedRuleCardCounts,
  writeCachedRuleCardCounts
} from './rule-card-counts-cache'
import {
  computeRuleCardMetrics,
  createInitialStartupPollState,
  evaluateStartupPollStep,
  RULE_CARD_STARTUP_POLL_INTERVAL_MS,
  type StartupPollState
} from './rule-card-counts-model'

const RULE_CARD_REFRESH_DEBOUNCE_MS = 150
const RULE_CARD_IDLE_REFRESH_DELAY_MS = 2000
const QUICK_RULES_SWR_KEY = ['quickRules', GLOBAL_QUICK_RULES_PROFILE_ID] as const

export type { CachedRuleCardCounts } from './rule-card-counts-cache'

export interface RuleCardDisplayCounts {
  providerText: string
  ruleText: string
}

function clearTimerRef(timerRef: MutableRefObject<number | null>): void {
  if (timerRef.current === null) {
    return
  }

  window.clearTimeout(timerRef.current)
  timerRef.current = null
}

/**
 * 管理侧边栏规则卡片的规则集/规则总数计算、本地缓存复用、事件防抖与批量更新逻辑。
 */
export function useRuleCardCounts(match: boolean) {
  const { t } = useI18n()
  const disabledRules = useRulesStore((state) => state.disabledRules)
  const rulesData = useRulesStore((state) => state.rules)
  const rulesError = useRulesStore((state) => state.rulesError)
  const mutateRules = useRulesStore((state) => state.fetchRules)
  const [updating, setUpdating] = useState(false)
  const [startupCountsReady, setStartupCountsReady] = useState(false)
  const [ruleCardFetchReady, setRuleCardFetchReady] = useState(match)
  const [cachedCounts, setCachedCounts] = useState<CachedRuleCardCounts | null>(() =>
    readCachedRuleCardCounts()
  )
  const retryTimerRef = useRef<number | null>(null)
  const refreshTimerRef = useRef<number | null>(null)
  const startupPollTimerRef = useRef<number | null>(null)
  const startupPollStateRef = useRef<StartupPollState>(createInitialStartupPollState())
  const pendingCountCommitReasonRef = useRef<string | null>(
    cachedCounts?.providerSignature ? null : 'initial'
  )

  const resetStartupCountsState = useCallback((): void => {
    setStartupCountsReady(false)
    startupPollStateRef.current = createInitialStartupPollState()
    clearTimerRef(startupPollTimerRef)
  }, [])

  const {
    data: providersData,
    error: providersError,
    mutate: mutateProviders
  } = useSWR(ruleCardFetchReady ? 'mihomoRuleProviders' : null, mihomoRuleProviders, {
    shouldRetryOnError: false,
    refreshInterval: match ? 30000 : 0
  })
  const {
    data: runtimeConfig,
    error: runtimeConfigError,
    mutate: mutateRuntimeConfig
  } = useSWR(ruleCardFetchReady ? 'runtimeConfig' : null, getRuntimeConfig, {
    shouldRetryOnError: false,
    refreshInterval: match ? 30000 : 0
  })
  const { data: quickRulesData, mutate: mutateQuickRules } = useSWR(
    ruleCardFetchReady ? QUICK_RULES_SWR_KEY : null,
    () => getQuickRules(GLOBAL_QUICK_RULES_PROFILE_ID),
    {
      shouldRetryOnError: false
    }
  )

  const providerMap = providersData?.providers

  const metrics = useMemo(
    () =>
      computeRuleCardMetrics({
        providerMap,
        rules: rulesData?.rules,
        disabledRules,
        runtimeConfig,
        quickRulesData
      }),
    [disabledRules, providerMap, quickRulesData, rulesData?.rules, runtimeConfig]
  )

  const { updatableProviderNames } = metrics

  const displayCounts = useMemo<RuleCardDisplayCounts>(() => {
    if (cachedCounts) {
      return {
        providerText: t('sidebar.ruleProviders', {
          count: cachedCounts.providerCount.toLocaleString()
        }),
        ruleText: t('sidebar.rulesCount', { count: cachedCounts.ruleCount.toLocaleString() })
      }
    }

    return {
      providerText: t('sidebar.ruleProvidersLoading'),
      ruleText: t('sidebar.rulesLoading')
    }
  }, [cachedCounts, t])

  useEffect(() => {
    if (ruleCardFetchReady) {
      if (rulesData === undefined) {
        void mutateRules()
      }
      return
    }

    if (match) {
      // eslint-disable-next-line @eslint-react/set-state-in-effect -- Entering the rules page must enable its external data subscriptions immediately.
      setRuleCardFetchReady(true)
      return
    }

    return scheduleIdleTask(() => {
      if (!document.hidden) {
        setRuleCardFetchReady(true)
      }
    }, RULE_CARD_IDLE_REFRESH_DELAY_MS)
  }, [match, mutateRules, ruleCardFetchReady, rulesData])

  const commitRuleCardCounts = useCallback((counts: CachedRuleCardCounts): void => {
    if (!isValidRuleCardCounts(counts)) {
      return
    }

    setCachedCounts((previous) => {
      if (hasSameRuleCardCounts(previous, counts)) {
        return previous
      }

      writeCachedRuleCardCounts(counts)
      return counts
    })
  }, [])

  const updateAll = useCallback(async (): Promise<void> => {
    if (updating || updatableProviderNames.length === 0) return

    setUpdating(true)
    try {
      await Promise.all(updatableProviderNames.map((name) => mihomoUpdateRuleProviders(name)))
      await Promise.all([mutateProviders(), mutateRuntimeConfig(), mutateRules()])
    } catch (e) {
      notifyError(e, { title: t('sidebar.ruleProviderUpdateFailed') })
    } finally {
      setUpdating(false)
    }
  }, [mutateProviders, mutateRules, mutateRuntimeConfig, t, updatableProviderNames, updating])

  useEffect(() => {
    const refresh = (): void => {
      clearTimerRef(retryTimerRef)
      void mutateProviders()
      void mutateRuntimeConfig()
      void mutateRules()
      void mutateQuickRules()
    }

    const scheduleRefresh = (
      waitForStableCounts = false,
      commitReason: string | null = null
    ): void => {
      if (commitReason) {
        pendingCountCommitReasonRef.current = commitReason
      }

      if (waitForStableCounts) {
        resetStartupCountsState()
      }

      clearTimerRef(refreshTimerRef)
      // eslint-disable-next-line @eslint-react/web-api-no-leaked-timeout -- clearTimerRef cancels this debounce on replacement and effect cleanup.
      refreshTimerRef.current = window.setTimeout(() => {
        refreshTimerRef.current = null
        if (!ruleCardFetchReady) {
          setRuleCardFetchReady(true)
          return
        }
        refresh()
      }, RULE_CARD_REFRESH_DEBOUNCE_MS)
    }

    const handleVisibilityChange = (): void => {
      if (!document.hidden) {
        scheduleRefresh(false)
      }
    }

    const offCoreStarted = onIpc(ON.coreStarted, () => scheduleRefresh(true, 'core-started'))
    const offRulesUpdated = onIpc(ON.rulesUpdated, () => scheduleRefresh(true, 'rules-updated'))
    const offProfileConfigUpdated = onIpc(ON.profileConfigUpdated, () =>
      scheduleRefresh(true, 'local-rule-config')
    )
    const offOverrideConfigUpdated = onIpc(ON.overrideConfigUpdated, () =>
      scheduleRefresh(true, 'local-rule-config')
    )
    const offQuickRulesConfigUpdated = onIpc(ON.quickRulesConfigUpdated, () =>
      scheduleRefresh(true, 'local-rule-config')
    )
    const offControledConfigUpdated = onIpc(ON.controledMihomoConfigUpdated, () =>
      scheduleRefresh()
    )
    const handleRuleProviderUpdated = (): void => {
      scheduleRefresh(true, 'manual-rule-provider-update')
    }
    const handleRuleUsageChanged = (): void => {
      scheduleRefresh(true, 'manual-rule-usage-change')
    }
    document.addEventListener('visibilitychange', handleVisibilityChange)
    window.addEventListener(RULE_PROVIDER_UPDATED_EVENT, handleRuleProviderUpdated)
    window.addEventListener(RULE_USAGE_CHANGED_EVENT, handleRuleUsageChanged)

    return (): void => {
      clearTimerRef(retryTimerRef)
      clearTimerRef(refreshTimerRef)
      clearTimerRef(startupPollTimerRef)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      offCoreStarted()
      offRulesUpdated()
      offProfileConfigUpdated()
      offOverrideConfigUpdated()
      offQuickRulesConfigUpdated()
      offControledConfigUpdated()
      window.removeEventListener(RULE_PROVIDER_UPDATED_EVENT, handleRuleProviderUpdated)
      window.removeEventListener(RULE_USAGE_CHANGED_EVENT, handleRuleUsageChanged)
    }
  }, [
    mutateProviders,
    mutateQuickRules,
    mutateRuntimeConfig,
    mutateRules,
    resetStartupCountsState,
    ruleCardFetchReady
  ])

  useEffect(() => {
    clearTimerRef(retryTimerRef)

    if (
      (!isExpectedMihomoUnavailableError(providersError) &&
        !isExpectedMihomoUnavailableError(runtimeConfigError) &&
        !isExpectedMihomoUnavailableError(rulesError)) ||
      document.hidden
    ) {
      return
    }

    // eslint-disable-next-line @eslint-react/web-api-no-leaked-timeout -- clearTimerRef cancels this retry at effect start and cleanup.
    retryTimerRef.current = window.setTimeout(() => {
      retryTimerRef.current = null
      void mutateProviders()
      void mutateRuntimeConfig()
      void mutateRules()
    }, 1200)

    return (): void => {
      clearTimerRef(retryTimerRef)
    }
  }, [
    mutateProviders,
    mutateRules,
    mutateRuntimeConfig,
    providersError,
    rulesError,
    runtimeConfigError
  ])

  const hasAllSources = Boolean(providerMap && runtimeConfig && rulesData && quickRulesData)
  useEffect(() => {
    const decision = evaluateStartupPollStep({
      hasAllSources,
      providerMap,
      rules: rulesData?.rules,
      startupCountsReady,
      cachedCounts,
      pendingCommitReason: pendingCountCommitReasonRef.current,
      metrics,
      state: startupPollStateRef.current
    })

    startupPollStateRef.current = decision.nextState

    if (!hasAllSources) {
      // eslint-disable-next-line @eslint-react/set-state-in-effect -- Readiness follows the external source snapshot used by the startup poller.
      setStartupCountsReady(false)
      clearTimerRef(startupPollTimerRef)
      return
    }

    if (decision.commitCounts) {
      commitRuleCardCounts(decision.commitCounts)
    }
    if (decision.clearPendingReason) {
      pendingCountCommitReasonRef.current = null
    }
    if (decision.markReady) {
      setStartupCountsReady(true)
      clearTimerRef(startupPollTimerRef)
      return
    }

    if (!decision.schedulePoll) {
      return
    }

    clearTimerRef(startupPollTimerRef)
    // eslint-disable-next-line @eslint-react/web-api-no-leaked-timeout -- clearTimerRef cancels the startup poll on reschedule and cleanup.
    startupPollTimerRef.current = window.setTimeout(() => {
      startupPollTimerRef.current = null
      startupPollStateRef.current = {
        ...startupPollStateRef.current,
        attempts: startupPollStateRef.current.attempts + 1
      }
      void Promise.all([mutateProviders(), mutateRuntimeConfig(), mutateRules()])
    }, RULE_CARD_STARTUP_POLL_INTERVAL_MS)

    return (): void => {
      clearTimerRef(startupPollTimerRef)
    }
  }, [
    cachedCounts,
    commitRuleCardCounts,
    hasAllSources,
    metrics,
    mutateProviders,
    mutateRules,
    mutateRuntimeConfig,
    providerMap,
    quickRulesData,
    rulesData?.rules,
    runtimeConfig,
    startupCountsReady
  ])

  return {
    displayCounts,
    updating,
    hasUpdatableProviders: updatableProviderNames.length > 0,
    updateAll
  }
}
