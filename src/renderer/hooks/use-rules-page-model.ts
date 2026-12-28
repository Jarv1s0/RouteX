import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import useSWR from 'swr'
import { useRules } from '@renderer/hooks/use-rules'
import { useGroups } from '@renderer/hooks/use-groups'
import { useCopyFeedback } from '@renderer/hooks/use-copy-feedback'
import { includesIgnoreCase } from '@renderer/utils/includes'
import {
  getRuntimeConfig,
  mihomoRuleProviders,
  mihomoToggleRuleDisabled,
  mihomoUpdateRuleProviders
} from '@renderer/api/mihomo'
import {
  GLOBAL_QUICK_RULES_PROFILE_ID,
  getQuickRules,
  setAllQuickRulesEnabled
} from '@renderer/api/quick-rules'
import { ON, onIpc } from '@renderer/utils/ipc-channels'
import { useRulesStore } from '@renderer/store/use-rules-store'
import { notifyError, notifySuccess } from '@renderer/utils/notify'
import { BUILT_IN_RULE_TARGETS } from '@renderer/utils/rule-targets'
import { useI18n } from '@renderer/i18n'
import type { RemoteRuleListItem } from '@renderer/components/rules/remote-rules-tab'

const RULE_PROVIDER_UPDATE_CONCURRENCY = 4

const normalizeRuleType = (type: string): string => type.replace(/[^a-z0-9]/gi, '').toLowerCase()

const isRemoteRule = (rule: ControllerRulesDetail): boolean => {
  return normalizeRuleType(rule.type) === 'ruleset'
}

const runtimeEntryName = (entry: unknown): string | undefined => {
  if (!entry || typeof entry !== 'object') return undefined
  const name = (entry as { name?: unknown }).name
  return typeof name === 'string' && name.trim() ? name : undefined
}

export function useRulesPageModel() {
  const { t } = useI18n()
  const { rules, mutate: mutateRules } = useRules()
  const [filter, setFilter] = useState('')
  const deferredFilter = useDeferredValue(filter)
  const [activeTab, setActiveTab] = useState('local')
  const [updating, setUpdating] = useState<Record<string, boolean>>({})
  const [updatingAll, setUpdatingAll] = useState(false)
  const updatingProvidersRef = useRef(new Set<string>())
  const [editingQuickRule, setEditingQuickRule] = useState<QuickRule | null>(null)
  const [isQuickRuleModalOpen, setIsQuickRuleModalOpen] = useState(false)
  const [batchTogglingQuickRules, setBatchTogglingQuickRules] = useState(false)
  const { groups = [] } = useGroups()
  const { isCopied, copy } = useCopyFeedback({
    timeoutMs: 1500,
    onSuccess: () => notifySuccess(t('page.rules.copiedYaml')),
    onError: (error) => notifyError(error)
  })
  const yamlCopied = isCopied()

  const disabledRules = useRulesStore((state) => state.disabledRules)
  const setRuleDisabledBatch = useRulesStore((state) => state.setRuleDisabledBatch)
  const toggleRuleDisabled = useRulesStore((state) => state.toggleRuleDisabled)

  const initializedRef = useRef(false)
  const prevRulesLengthRef = useRef(0)

  useEffect(() => {
    if (!rules?.rules) return

    if (initializedRef.current && rules.rules.length === prevRulesLengthRef.current) {
      return
    }

    const updates: Record<number, boolean> = {}
    let hasUpdates = false

    rules.rules.forEach((rule, index) => {
      if (rule.disabled && disabledRules[index] === undefined) {
        updates[index] = true
        hasUpdates = true
      }
    })

    if (hasUpdates) {
      setRuleDisabledBatch(updates)
    }

    initializedRef.current = true
    prevRulesLengthRef.current = rules.rules.length
  }, [disabledRules, rules, setRuleDisabledBatch])

  const toggleRule = useCallback(
    async (index: number) => {
      const currentDisabled = disabledRules[index] || false
      const newDisabled = !currentDisabled

      toggleRuleDisabled(index)

      try {
        await mihomoToggleRuleDisabled({ [index]: newDisabled })
      } catch (error) {
        toggleRuleDisabled(index)
        notifyError(error)
      }
    },
    [disabledRules, toggleRuleDisabled]
  )

  const { data: providersData, mutate } = useSWR('mihomoRuleProviders', mihomoRuleProviders, {
    errorRetryInterval: 200,
    errorRetryCount: 10
  })
  const { data: runtimeConfig } = useSWR('runtimeConfig', getRuntimeConfig)
  const quickRulesProfileId = GLOBAL_QUICK_RULES_PROFILE_ID
  const { data: quickRulesData, mutate: mutateQuickRules } = useSWR(
    ['quickRules', quickRulesProfileId],
    () => getQuickRules(quickRulesProfileId)
  )

  useEffect(() => {
    const handleQuickRulesUpdated = (): void => {
      mutateQuickRules()
    }
    const offQuickRulesUpdated = onIpc(ON.quickRulesConfigUpdated, handleQuickRulesUpdated)

    return (): void => {
      offQuickRulesUpdated()
    }
  }, [mutateQuickRules])

  const updateProvider = useCallback(
    async (name: string, options?: { skipMutate?: boolean }): Promise<boolean> => {
      if (updatingProvidersRef.current.has(name)) {
        return false
      }

      updatingProvidersRef.current.add(name)
      setUpdating((prev) => ({ ...prev, [name]: true }))
      try {
        await mihomoUpdateRuleProviders(name)
        if (!options?.skipMutate) {
          await mutate()
        }
        return true
      } catch (e) {
        notifyError(e, { title: t('rules.updateProviderFailed', { name, error: String(e) }) })
        return false
      } finally {
        updatingProvidersRef.current.delete(name)
        setUpdating((prev) => ({ ...prev, [name]: false }))
      }
    },
    [mutate, t]
  )

  const onUpdate = useCallback(
    async (name: string): Promise<void> => {
      await updateProvider(name)
    },
    [updateProvider]
  )

  const updateAll = useCallback(async (): Promise<void> => {
    if (!providersData || updatingAll) return
    const providerNames = Object.values(providersData.providers)
      .map((provider) => provider.name)
      .filter((name) => !updatingProvidersRef.current.has(name))
    if (providerNames.length === 0) return

    setUpdatingAll(true)
    let nextIndex = 0
    let updatedAny = false

    const workerCount = Math.min(RULE_PROVIDER_UPDATE_CONCURRENCY, providerNames.length)
    try {
      await Promise.all(
        Array.from({ length: workerCount }, async () => {
          while (nextIndex < providerNames.length) {
            const name = providerNames[nextIndex]
            nextIndex += 1
            const ok = await updateProvider(name, { skipMutate: true })
            if (ok) {
              updatedAny = true
            }
          }
        })
      )
      if (updatedAny) {
        await mutate()
      }
    } finally {
      setUpdatingAll(false)
    }
  }, [mutate, providersData, updateProvider, updatingAll])

  const remoteRuleIndices = useMemo(() => {
    if (!rules?.rules) return []
    const remote: number[] = []
    rules.rules.forEach((rule, index) => {
      if (isRemoteRule(rule)) {
        remote.push(index)
      }
    })
    return remote
  }, [rules])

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

  const missingRuleTargetIds = useMemo(() => {
    const ids = new Set<string>()
    if (!runtimeConfig) {
      return ids
    }
    for (const rule of quickRulesData?.rules ?? []) {
      if (rule.enabled && !runtimeRuleTargets.has(rule.target)) {
        ids.add(rule.id)
      }
    }
    return ids
  }, [quickRulesData, runtimeConfig, runtimeRuleTargets])

  const filteredQuickRules = useMemo(() => {
    const quickRules = quickRulesData?.rules || []

    return quickRules.filter((rule) => {
      if (deferredFilter === '') return true
      return (
        includesIgnoreCase(rule.type, deferredFilter) ||
        includesIgnoreCase(rule.value, deferredFilter) ||
        includesIgnoreCase(rule.target, deferredFilter) ||
        includesIgnoreCase(rule.source, deferredFilter)
      )
    })
  }, [deferredFilter, quickRulesData])

  const baseRemoteItems = useMemo(() => {
    if (!rules?.rules || !providersData) return []

    const firstSeenItems = new Map<string, RemoteRuleListItem>()

    remoteRuleIndices.forEach((index) => {
      const rule = rules.rules[index]
      if (!rule) return

      const providerName = rule.payload
      if (firstSeenItems.has(providerName)) return

      const provider = providersData.providers[providerName]
      firstSeenItems.set(providerName, { rule, provider, originalIndex: index })
    })

    const items = Array.from(firstSeenItems.values())

    const allProviders = Object.values(providersData.providers)
    const unusedProviders = allProviders.filter((p) => !firstSeenItems.has(p.name))

    unusedProviders.sort((a, b) => {
      const order: Record<string, number> = { File: 1, Inline: 2, HTTP: 3 }
      return (order[a.vehicleType] || 4) - (order[b.vehicleType] || 4)
    })

    unusedProviders.forEach((provider) => {
      items.push({ provider })
    })

    return items
  }, [remoteRuleIndices, rules, providersData])

  const isRemoteItemDisabled = useCallback(
    (item: RemoteRuleListItem): boolean => {
      return item.originalIndex !== undefined
        ? disabledRules[item.originalIndex] || item.rule?.disabled || false
        : false
    },
    [disabledRules]
  )

  const remoteItems = useMemo(() => {
    if (deferredFilter === '') return baseRemoteItems

    const matchingRules = new Map<string, { rule: ControllerRulesDetail; originalIndex: number }>()
    for (const index of remoteRuleIndices) {
      const rule = rules!.rules[index]
      if (
        !matchingRules.has(rule.payload) &&
        (includesIgnoreCase(rule.payload, deferredFilter) ||
          includesIgnoreCase(rule.type, deferredFilter) ||
          includesIgnoreCase(rule.proxy, deferredFilter))
      ) {
        matchingRules.set(rule.payload, { rule, originalIndex: index })
      }
    }

    return baseRemoteItems.flatMap((item) => {
      const matchedRule = item.rule ? matchingRules.get(item.rule.payload) : undefined
      if (matchedRule) return [{ ...item, ...matchedRule }]
      const providerMatches =
        item.provider &&
        (includesIgnoreCase(item.provider.name, deferredFilter) ||
          includesIgnoreCase(item.provider.format, deferredFilter))
      return providerMatches ? [item] : []
    })
  }, [baseRemoteItems, deferredFilter, remoteRuleIndices, rules])

  const openCreateQuickRule = useCallback(() => {
    setEditingQuickRule(null)
    setIsQuickRuleModalOpen(true)
  }, [])

  const openEditQuickRule = useCallback((rule: QuickRule) => {
    setEditingQuickRule(rule)
    setIsQuickRuleModalOpen(true)
  }, [])

  const closeQuickRuleModal = useCallback(() => {
    setEditingQuickRule(null)
    setIsQuickRuleModalOpen(false)
  }, [])

  const allQuickRules = useMemo(() => quickRulesData?.rules ?? [], [quickRulesData?.rules])
  const hasEnabledQuickRules = useMemo(
    () => allQuickRules.some((rule) => rule.enabled),
    [allQuickRules]
  )

  const handleCopyQuickRulesYaml = useCallback(async () => {
    const sourceRules = filteredQuickRules.length > 0 ? filteredQuickRules : allQuickRules
    if (sourceRules.length === 0) return
    const lines = sourceRules.map((rule) => {
      const suffix = rule.noResolve ? ',no-resolve' : ''
      const entry = `${rule.type},${rule.value},${rule.target}${suffix}`
      return `  - ${entry}`
    })
    await copy(`rules:\n${lines.join('\n')}`)
  }, [allQuickRules, copy, filteredQuickRules])

  const handleToggleAllQuickRules = useCallback(async () => {
    if (batchTogglingQuickRules || allQuickRules.length === 0) return
    const nextEnabled = !hasEnabledQuickRules
    const previousQuickRulesData = quickRulesData

    const runtimePatch: Record<number, boolean> = {}
    const rollbackPatch: Record<number, boolean> = {}
    if (quickRulesData?.enabled !== false) {
      let runtimeIndex = 0
      for (const rule of allQuickRules) {
        if (!runtimeRuleTargets.has(rule.target) && !runtimeRuleTargets.has('Proxy')) {
          continue
        }
        runtimePatch[runtimeIndex] = !nextEnabled
        rollbackPatch[runtimeIndex] = !rule.enabled
        runtimeIndex += 1
      }
    }

    setBatchTogglingQuickRules(true)
    await mutateQuickRules(
      (current) =>
        current
          ? {
              ...current,
              rules: current.rules.map((item) => ({ ...item, enabled: nextEnabled }))
            }
          : current,
      { revalidate: false }
    )

    try {
      if (Object.keys(runtimePatch).length > 0) {
        await mihomoToggleRuleDisabled(runtimePatch)
      }
      await setAllQuickRulesEnabled(quickRulesProfileId, nextEnabled)
      await mutateQuickRules()
      setTimeout(() => {
        void mutateRules()
      }, 250)
    } catch (error) {
      if (Object.keys(rollbackPatch).length > 0) {
        await mihomoToggleRuleDisabled(rollbackPatch).catch(() => undefined)
      }
      await mutateQuickRules(previousQuickRulesData, { revalidate: false })
      notifyError(t('rules.toggleFailed', { error: String(error) }))
    } finally {
      setBatchTogglingQuickRules(false)
    }
  }, [
    allQuickRules,
    batchTogglingQuickRules,
    hasEnabledQuickRules,
    mutateQuickRules,
    mutateRules,
    quickRulesData,
    quickRulesProfileId,
    runtimeRuleTargets,
    t
  ])

  return {
    filter,
    setFilter,
    deferredFilter,
    activeTab,
    setActiveTab,
    updating,
    updatingAll,
    editingQuickRule,
    isQuickRuleModalOpen,
    batchTogglingQuickRules,
    groups,
    yamlCopied,
    quickRulesProfileId,
    quickRulesData,
    mutateQuickRules,
    mutateRules,
    runtimeRuleTargets,
    missingRuleTargetIds,
    filteredQuickRules,
    allQuickRules,
    hasEnabledQuickRules,
    baseRemoteItems,
    remoteItems,
    isRemoteItemDisabled,
    toggleRule,
    onUpdate,
    updateAll,
    openCreateQuickRule,
    openEditQuickRule,
    closeQuickRuleModal,
    handleCopyQuickRulesYaml,
    handleToggleAllQuickRules
  }
}
