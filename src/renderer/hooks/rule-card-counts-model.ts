import { BUILT_IN_RULE_TARGETS } from '@renderer/utils/rule-targets'
import { countRuleProviderRules, hasPendingRuleProviderCounts } from '@renderer/utils/rule-card-counts'
import type { CachedRuleCardCounts } from './rule-card-counts-cache'

export const RULE_CARD_STARTUP_POLL_INTERVAL_MS = 800
export const RULE_CARD_STARTUP_POLL_MAX_ATTEMPTS = 75

type ProviderEntry = {
  name: string
  ruleCount: number
  updatedAt?: string
  vehicleType?: string
}

export interface ComputedRuleCardMetrics {
  providerCount: number
  providerSignature: string
  updatableProviderNames: string[]
  ruleCount: number
  countsSignature: string
}

export interface StartupPollState {
  signature: string
  stableHits: number
  attempts: number
}

export interface StartupPollDecision {
  nextState: StartupPollState
  commitCounts: CachedRuleCardCounts | null
  clearPendingReason: boolean
  markReady: boolean
  schedulePoll: boolean
}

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

export function computeRuleCardMetrics(params: {
  providerMap: Record<string, ProviderEntry> | undefined
  rules: ControllerRulesDetail[] | undefined
  disabledRules: Record<string, boolean>
  runtimeConfig: Partial<MihomoConfig> | undefined
  quickRulesData: { enabled?: boolean; rules: QuickRule[] } | undefined
}): ComputedRuleCardMetrics {
  const { providerMap, rules, disabledRules, runtimeConfig, quickRulesData } = params
  const providerCount = providerMap ? Object.keys(providerMap).length : 0
  const providerSignature = providerMap
    ? Object.values(providerMap)
        .map((provider) => `${provider.name}:${provider.ruleCount}:${provider.updatedAt ?? ''}`)
        .sort()
        .join('|')
    : ''
  const updatableProviderNames = providerMap
    ? Object.entries(providerMap)
        .filter(([, provider]) => provider.vehicleType === 'HTTP')
        .map(([name]) => name)
    : []

  const disabledRuleIndices = Object.entries(disabledRules)
    .filter(([, disabled]) => disabled)
    .map(([index]) => Number.parseInt(index, 10))
    .filter(Number.isInteger)

  const providerRuleCount = countRuleProviderRules(providerMap, rules, disabledRuleIndices)

  const runtimeRuleTargets = new Set(BUILT_IN_RULE_TARGETS)
  runtimeConfig?.proxies?.forEach((entry) => {
    const name = runtimeEntryName(entry)
    if (name) runtimeRuleTargets.add(name)
  })
  runtimeConfig?.['proxy-groups']?.forEach((entry) => {
    const name = runtimeEntryName(entry)
    if (name) runtimeRuleTargets.add(name)
  })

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

  const ruleCount = providerRuleCount + manualRuleCount
  const countsSignature = `${providerCount}:${ruleCount}:${providerSignature}`

  return {
    providerCount,
    providerSignature,
    updatableProviderNames,
    ruleCount,
    countsSignature
  }
}

export function createInitialStartupPollState(): StartupPollState {
  return {
    signature: '',
    stableHits: 0,
    attempts: 0
  }
}

export function evaluateStartupPollStep(params: {
  hasAllSources: boolean
  providerMap: Record<string, ProviderEntry> | undefined
  rules: ControllerRulesDetail[] | undefined
  startupCountsReady: boolean
  cachedCounts: CachedRuleCardCounts | null
  pendingCommitReason: string | null
  metrics: ComputedRuleCardMetrics
  state: StartupPollState
}): StartupPollDecision {
  const {
    hasAllSources,
    providerMap,
    rules,
    startupCountsReady,
    cachedCounts,
    pendingCommitReason,
    metrics,
    state
  } = params

  if (!hasAllSources) {
    return {
      nextState: createInitialStartupPollState(),
      commitCounts: null,
      clearPendingReason: false,
      markReady: false,
      schedulePoll: false
    }
  }

  const providerCountsPending = hasPendingRuleProviderCounts(providerMap, rules)
  const currentCounts: CachedRuleCardCounts = {
    providerCount: metrics.providerCount,
    ruleCount: metrics.ruleCount,
    providerSignature: metrics.providerSignature
  }

  if (startupCountsReady) {
    const needsCommit =
      !providerCountsPending &&
      (!cachedCounts ||
        cachedCounts.providerCount !== metrics.providerCount ||
        cachedCounts.ruleCount !== metrics.ruleCount ||
        cachedCounts.providerSignature !== metrics.providerSignature)

    return {
      nextState: state,
      commitCounts: needsCommit ? currentCounts : null,
      clearPendingReason: false,
      markReady: false,
      schedulePoll: false
    }
  }

  const nextState: StartupPollState =
    state.signature === metrics.countsSignature
      ? { ...state, stableHits: state.stableHits + 1 }
      : { signature: metrics.countsSignature, stableHits: 0, attempts: state.attempts }

  const countsStable =
    !providerCountsPending &&
    (nextState.stableHits >= 1 || nextState.attempts >= RULE_CARD_STARTUP_POLL_MAX_ATTEMPTS)

  if (countsStable) {
    const providerSignatureChanged =
      !!cachedCounts?.providerSignature &&
      cachedCounts.providerSignature !== metrics.providerSignature
    const needsInitialCommit = !cachedCounts || !cachedCounts.providerSignature
    const shouldCommit =
      needsInitialCommit || !!pendingCommitReason || providerSignatureChanged

    if (shouldCommit) {
      return {
        nextState,
        commitCounts: currentCounts,
        clearPendingReason: true,
        markReady: true,
        schedulePoll: false
      }
    }

    if (nextState.attempts >= RULE_CARD_STARTUP_POLL_MAX_ATTEMPTS) {
      return {
        nextState,
        commitCounts: null,
        clearPendingReason: false,
        markReady: true,
        schedulePoll: false
      }
    }
  }

  return {
    nextState,
    commitCounts: null,
    clearPendingReason: false,
    markReady: false,
    schedulePoll: true
  }
}
