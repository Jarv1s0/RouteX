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
import { BUILT_IN_RULE_TARGETS } from '@renderer/utils/rule-targets'
import {
  countRuleProviderRules,
  hasPendingRuleProviderCounts
} from '@renderer/utils/rule-card-counts'

const RULE_CARD_REFRESH_DEBOUNCE_MS = 150
const RULE_CARD_STARTUP_POLL_INTERVAL_MS = 800
const RULE_CARD_STARTUP_POLL_MAX_ATTEMPTS = 75
const RULE_CARD_COUNT_CACHE_KEY = 'routex:rule-card-counts'
const RULE_CARD_IDLE_REFRESH_DELAY_MS = 2000
const QUICK_RULES_SWR_KEY = ['quickRules', GLOBAL_QUICK_RULES_PROFILE_ID] as const

const runtimeEntryName = (entry: unknown): string | undefined => {
  if (!entry || typeof entry !== 'object') return undefined
  const name = (entry as { name?: unknown }).name
  return typeof name === 'string' && name.trim() ? name : undefined
}

const quickRuleString = (rule: QuickRule): string => {
  let text = `${rule.type},${rule.value},${rule.target}`
  if (rule.noResolve) {
    text += ',no-resolve'
  }
  return text
}

interface CachedRuleCardCounts {
  providerCount: number
  ruleCount: number
  providerSignature?: string
}

export interface RuleCardDisplayCounts {
  providerText: string
  ruleText: string
}

function readCachedRuleCardCounts(): CachedRuleCardCounts | null {
  try {
    const raw = window.localStorage.getItem(RULE_CARD_COUNT_CACHE_KEY)
    if (!raw) {
      return null
    }

    const parsed = JSON.parse(raw) as Partial<CachedRuleCardCounts>
    if (
      typeof parsed.providerCount !== 'number' ||
      !Number.isFinite(parsed.providerCount) ||
      typeof parsed.ruleCount !== 'number' ||
      !Number.isFinite(parsed.ruleCount)
    ) {
      return null
    }

    return {
      providerCount: parsed.providerCount,
      ruleCount: parsed.ruleCount,
      providerSignature:
        typeof parsed.providerSignature === 'string' ? parsed.providerSignature : undefined
    }
  } catch {
    return null
  }
}

function writeCachedRuleCardCounts(counts: CachedRuleCardCounts): void {
  try {
    window.localStorage.setItem(RULE_CARD_COUNT_CACHE_KEY, JSON.stringify(counts))
  } catch {
    // ignore storage write errors
  }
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
  const startupPollAttemptsRef = useRef(0)
  const startupStableHitsRef = useRef(0)
  const startupSignatureRef = useRef('')
  const pendingCountCommitReasonRef = useRef<string | null>(
    cachedCounts?.providerSignature ? null : 'initial'
  )

  const resetStartupCountsState = useCallback((): void => {
    setStartupCountsReady(false)
    startupSignatureRef.current = ''
    startupStableHitsRef.current = 0
    startupPollAttemptsRef.current = 0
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
  const disabledRuleIndices = useMemo(() => {
    return Object.entries(disabledRules)
      .filter(([, disabled]) => disabled)
      .map(([index]) => Number.parseInt(index, 10))
      .filter(Number.isInteger)
  }, [disabledRules])
  const { data: quickRulesData, mutate: mutateQuickRules } = useSWR(
    ruleCardFetchReady ? QUICK_RULES_SWR_KEY : null,
    () => getQuickRules(GLOBAL_QUICK_RULES_PROFILE_ID),
    {
      shouldRetryOnError: false
    }
  )

  const providerMap = providersData?.providers

  const providerCount = useMemo(() => {
    return providerMap ? Object.keys(providerMap).length : 0
  }, [providerMap])

  const providerSignature = useMemo(() => {
    if (!providerMap) return ''

    return Object.values(providerMap)
      .map((provider) => `${provider.name}:${provider.ruleCount}:${provider.updatedAt ?? ''}`)
      .sort()
      .join('|')
  }, [providerMap])

  const updatableProviderNames = useMemo(() => {
    if (!providerMap) return []
    return Object.entries(providerMap)
      .filter(([, provider]) => provider.vehicleType === 'HTTP')
      .map(([name]) => name)
  }, [providerMap])

  const runtimeRuleTargets = useMemo(() => {
    const targets = new Set(BUILT_IN_RULE_TARGETS)
    runtimeConfig?.proxies?.forEach((entry) => {
      const name = runtimeEntryName(entry)
      if (name) targets.add(name)
    })
    runtimeConfig?.['proxy-groups']?.forEach((entry) => {
      const name = runtimeEntryName(entry)
      if (name) targets.add(name)
    })
    return targets
  }, [runtimeConfig])

  const ruleCount = useMemo(() => {
    const providerRuleCount = countRuleProviderRules(
      providerMap,
      rulesData?.rules,
      disabledRuleIndices
    )

    const runtimeRules = Array.isArray(runtimeConfig?.rules) ? runtimeConfig.rules : []
    let manualRuleCount = runtimeRules.length
    if (quickRulesData) {
      const knownQuickRuleTexts = new Set(quickRulesData.rules.map(quickRuleString))
      let injectedQuickRuleCount = 0
      for (const ruleText of runtimeRules) {
        if (!knownQuickRuleTexts.has(ruleText)) {
          break
        }
        injectedQuickRuleCount += 1
      }

      const expectedQuickRuleCount =
        quickRulesData.enabled === false
          ? 0
          : quickRulesData.rules.filter(
              (rule) => rule.enabled && runtimeRuleTargets.has(rule.target)
            ).length
      manualRuleCount =
        Math.max(0, runtimeRules.length - injectedQuickRuleCount) + expectedQuickRuleCount
    }

    return providerRuleCount + manualRuleCount
  }, [
    disabledRuleIndices,
    providerMap,
    quickRulesData,
    rulesData,
    runtimeConfig,
    runtimeRuleTargets
  ])

  const countsSignature = useMemo(() => {
    return `${providerCount}:${ruleCount}:${providerSignature}`
  }, [providerCount, providerSignature, ruleCount])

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
    if (
      !Number.isFinite(counts.providerCount) ||
      !Number.isFinite(counts.ruleCount) ||
      counts.providerCount < 0 ||
      counts.ruleCount < 0
    ) {
      return
    }

    setCachedCounts((previous) => {
      if (
        previous?.providerCount === counts.providerCount &&
        previous.ruleCount === counts.ruleCount &&
        previous.providerSignature === counts.providerSignature
      ) {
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

  useEffect(() => {
    if (!providerMap || !runtimeConfig || !rulesData || !quickRulesData) {
      resetStartupCountsState()
      return
    }

    const providerCountsPending = hasPendingRuleProviderCounts(providerMap, rulesData.rules)

    if (startupCountsReady) {
      if (
        !providerCountsPending &&
        (!cachedCounts ||
          cachedCounts.providerCount !== providerCount ||
          cachedCounts.ruleCount !== ruleCount ||
          cachedCounts.providerSignature !== providerSignature)
      ) {
        commitRuleCardCounts({ providerCount, ruleCount, providerSignature })
      }
      return
    }

    if (startupSignatureRef.current === countsSignature) {
      startupStableHitsRef.current += 1
    } else {
      startupSignatureRef.current = countsSignature
      startupStableHitsRef.current = 0
    }

    const countsStable =
      !providerCountsPending &&
      (startupStableHitsRef.current >= 1 ||
        startupPollAttemptsRef.current >= RULE_CARD_STARTUP_POLL_MAX_ATTEMPTS)

    if (countsStable) {
      const providerSignatureChanged =
        !!cachedCounts?.providerSignature && cachedCounts.providerSignature !== providerSignature
      const needsInitialCommit = !cachedCounts || !cachedCounts.providerSignature
      const shouldCommit =
        needsInitialCommit || !!pendingCountCommitReasonRef.current || providerSignatureChanged

      if (shouldCommit) {
        commitRuleCardCounts({ providerCount, ruleCount, providerSignature })
        pendingCountCommitReasonRef.current = null
        setStartupCountsReady(true)
        clearTimerRef(startupPollTimerRef)
        return
      }

      if (startupPollAttemptsRef.current >= RULE_CARD_STARTUP_POLL_MAX_ATTEMPTS) {
        setStartupCountsReady(true)
        clearTimerRef(startupPollTimerRef)
        return
      }
    }

    clearTimerRef(startupPollTimerRef)
    startupPollTimerRef.current = window.setTimeout(() => {
      startupPollTimerRef.current = null
      startupPollAttemptsRef.current += 1
      void Promise.all([mutateProviders(), mutateRuntimeConfig(), mutateRules()])
    }, RULE_CARD_STARTUP_POLL_INTERVAL_MS)

    return (): void => {
      clearTimerRef(startupPollTimerRef)
    }
  }, [
    countsSignature,
    cachedCounts,
    commitRuleCardCounts,
    mutateProviders,
    mutateRules,
    mutateRuntimeConfig,
    providerMap,
    providerCount,
    providerSignature,
    quickRulesData,
    resetStartupCountsState,
    ruleCount,
    rulesData,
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
