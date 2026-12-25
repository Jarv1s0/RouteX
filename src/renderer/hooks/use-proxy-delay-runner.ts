import { useCallback, useState } from 'react'
import { debugLog, warnLog } from '@renderer/utils/logger'
import {
  mihomoChangeProxy,
  mihomoCloseAllConnections,
  mihomoGroupDelay,
  mihomoProxyDelay
} from '@renderer/api/mihomo'
import { useGroupsStore } from '@renderer/store/use-groups-store'
import { getResolvedProxyTarget } from '@renderer/utils/proxy-delay'

const DEFAULT_DELAY_TEST_CONCURRENCY = 4
const MAX_DELAY_TEST_CONCURRENCY = 8
const AUTO_DELAY_TTL_MS = 5 * 60 * 1000
const NON_TESTABLE_BUILTIN_NAMES = new Set(['REJECT', 'REJECT-DROP', 'PASS'])
const NON_TESTABLE_BUILTIN_TYPES = new Set(['reject', 'rejectdrop', 'pass'])

function isNonTestableBuiltinProxy(proxy: ControllerProxiesDetail): boolean {
  const name = proxy.name?.trim().toUpperCase()
  if (name && NON_TESTABLE_BUILTIN_NAMES.has(name)) return true

  const type = proxy.type?.trim().toLowerCase()
  return Boolean(type && NON_TESTABLE_BUILTIN_TYPES.has(type))
}

export type ResolvedDelayTarget = {
  proxyName: string
  testUrl?: string
}

const DELAY_FLUSH_INTERVAL_MS = 180

export type RunDelayTargetsOptions = {
  groupsForLoading?: ControllerMixedGroup[]
  loadingGroupNames?: string[]
  loadingProxyNames?: string[]
  logScope: string
  concurrency?: number
  shouldContinue?: () => boolean
}

export function normalizeDelayTestConcurrency(value?: number): number {
  const parsed = Number.parseInt(String(value ?? DEFAULT_DELAY_TEST_CONCURRENCY), 10)
  if (!Number.isFinite(parsed)) return DEFAULT_DELAY_TEST_CONCURRENCY
  return Math.min(MAX_DELAY_TEST_CONCURRENCY, Math.max(1, parsed))
}

export function shouldAutoDelay(proxy?: ControllerProxiesDetail): boolean {
  if (!proxy || isNonTestableBuiltinProxy(proxy)) return false

  const latest = proxy.history?.[proxy.history.length - 1]
  if (!latest || latest.delay === 0) return true

  const time = Date.parse(latest.time)
  if (!Number.isFinite(time)) return true

  return Date.now() - time > AUTO_DELAY_TTL_MS
}

async function runWithConcurrency(
  tasks: Array<() => Promise<void>>,
  concurrency: number
): Promise<void> {
  let currentIndex = 0

  const worker = async (): Promise<void> => {
    while (true) {
      const taskIndex = currentIndex
      currentIndex += 1
      if (taskIndex >= tasks.length) return
      await tasks[taskIndex]()
    }
  }

  const workerCount = Math.min(concurrency, tasks.length)
  await Promise.all(Array.from({ length: workerCount }, () => worker()))
}

type OpenedGroupDelayPlan =
  | { mode: 'none' }
  | { mode: 'group' }
  | {
      mode: 'timeout-only'
      targets: ResolvedDelayTarget[]
      loadingProxyNames: string[]
    }

function classifyOpenedGroupDelay(group: ControllerMixedGroup): OpenedGroupDelayPlan {
  const timedOutTargets = new Map<string, ResolvedDelayTarget>()
  const loadingProxyNames = new Set<string>()
  let hasNonTimeoutStale = false

  for (const proxy of group.all || []) {
    const target = 'now' in proxy ? getResolvedProxyTarget(proxy) : proxy
    if (!target || !shouldAutoDelay(target)) continue

    const latest = target.history?.[target.history.length - 1]
    const isTimedOut = Boolean(latest && latest.delay === 0)
    if (!isTimedOut) {
      hasNonTimeoutStale = true
      break
    }

    loadingProxyNames.add(proxy.name)
    loadingProxyNames.add(target.name)
    if (!timedOutTargets.has(target.name)) {
      const testUrl = 'testUrl' in proxy && proxy.testUrl ? proxy.testUrl : group.testUrl
      timedOutTargets.set(target.name, {
        proxyName: target.name,
        testUrl
      })
    }
  }

  if (hasNonTimeoutStale) {
    return { mode: 'group' }
  }

  if (timedOutTargets.size > 0) {
    return {
      mode: 'timeout-only',
      targets: Array.from(timedOutTargets.values()),
      loadingProxyNames: Array.from(loadingProxyNames)
    }
  }

  return { mode: 'none' }
}

interface UseProxyDelayRunnerProps {
  mutate: (force?: boolean) => void | Promise<void>
  autoCloseConnection?: boolean
  delayTestConcurrency: number
}

export function useProxyDelayRunner({
  mutate,
  autoCloseConnection,
  delayTestConcurrency
}: UseProxyDelayRunnerProps) {
  const [delaying, setDelaying] = useState<Record<string, number>>({})
  const [delayingProxies, setDelayingProxies] = useState<Record<string, number>>({})

  const setGroupsDelaying = useCallback(
    (groupNames: string[], value: boolean): void => {
      if (groupNames.length === 0) return
      setDelaying((prev) => {
        const next = { ...prev }
        for (const name of groupNames) {
          next[name] = Math.max(0, (prev[name] ?? 0) + (value ? 1 : -1))
        }
        return next
      })
    },
    []
  )

  const setProxiesDelaying = useCallback(
    (proxyNames: string[], value: boolean): void => {
      if (proxyNames.length === 0) return
      setDelayingProxies((prev) => {
        const next = { ...prev }
        for (const name of proxyNames) {
          const count = Math.max(0, (prev[name] ?? 0) + (value ? 1 : -1))
          if (count === 0) {
            delete next[name]
          } else {
            next[name] = count
          }
        }
        return next
      })
    },
    []
  )

  const runDelayTargets = useCallback(
    async (
      delayTargets: ResolvedDelayTarget[],
      options: RunDelayTargetsOptions
    ): Promise<boolean> => {
      if (delayTargets.length === 0) return false
      if (options.shouldContinue && !options.shouldContinue()) return false

      const loadingGroupNames = Array.from(
        new Set([
          ...(options.loadingGroupNames || []),
          ...(options.groupsForLoading || []).map((group) => group.name)
        ])
      )
      const loadingProxyNames = Array.from(new Set(options.loadingProxyNames || []))
      setGroupsDelaying(loadingGroupNames, true)
      setProxiesDelaying(loadingProxyNames, true)

      let pendingDelays = new Map<string, number>()
      let flushTimer: ReturnType<typeof setTimeout> | undefined

      const flushPendingDelays = (): void => {
        if (flushTimer !== undefined) {
          clearTimeout(flushTimer)
          flushTimer = undefined
        }
        if (pendingDelays.size === 0) return
        const batch = pendingDelays
        pendingDelays = new Map<string, number>()
        const store = useGroupsStore.getState()
        for (const [proxyName, delay] of batch) {
          store.updateProxyDelay(proxyName, delay)
        }
      }

      const queueDelayUpdate = (proxyName: string, delay: number): void => {
        pendingDelays.set(proxyName, delay)
        if (flushTimer === undefined) {
          flushTimer = setTimeout(flushPendingDelays, DELAY_FLUSH_INTERVAL_MS)
        }
      }

      try {
        let hasSuccessfulProbe = false
        const tasks = delayTargets.map((target) => async (): Promise<void> => {
          if (options.shouldContinue && !options.shouldContinue()) return

          debugLog(`[proxy-delay:${options.logScope}] test proxy`, target.proxyName)
          await mihomoProxyDelay(target.proxyName, target.testUrl)
            .then((res) => {
              if (options.shouldContinue && !options.shouldContinue()) return
              if (res && typeof res.delay === 'number') {
                hasSuccessfulProbe ||= res.delay > 0
                queueDelayUpdate(target.proxyName, res.delay)
              }
            })
            .catch((error) => {
              warnLog(`[proxy-delay:${options.logScope}] failed`, target.proxyName, error)
            })
        })

        await runWithConcurrency(
          tasks,
          normalizeDelayTestConcurrency(options.concurrency ?? delayTestConcurrency)
        )
        flushPendingDelays()
        if (options.shouldContinue && !options.shouldContinue()) return false

        await mutate(true)
        return hasSuccessfulProbe && (options.shouldContinue?.() ?? true)
      } finally {
        if (flushTimer !== undefined) {
          clearTimeout(flushTimer)
          flushTimer = undefined
        }
        pendingDelays.clear()
        setGroupsDelaying(loadingGroupNames, false)
        setProxiesDelaying(loadingProxyNames, false)
      }
    },
    [setGroupsDelaying, setProxiesDelaying, delayTestConcurrency, mutate]
  )

  const onChangeProxy = useCallback(
    async (group: string, proxy: string): Promise<void> => {
      await mihomoChangeProxy(group, proxy)
      mutate()

      if (autoCloseConnection) {
        void mihomoCloseAllConnections(group).catch((error) => {
          warnLog('[proxy-select] close connections failed', group, error)
        })
      }
    },
    [autoCloseConnection, mutate]
  )

  const onProxyDelay = useCallback(
    async (proxy: string, url?: string): Promise<void> => {
      await runDelayTargets([{ proxyName: proxy, testUrl: url }], { logScope: 'single' })
    },
    [runDelayTargets]
  )

  const onGroupDelay = useCallback(
    async (group: ControllerMixedGroup | undefined): Promise<void> => {
      if (!group) return
      setGroupsDelaying([group.name], true)

      try {
        await mihomoGroupDelay(group.name, group.testUrl)
      } catch (error) {
        warnLog('[proxy-delay:group] failed', group.name, error)
      } finally {
        try {
          await mutate(true)
        } finally {
          setGroupsDelaying([group.name], false)
        }
      }
    },
    [mutate, setGroupsDelaying]
  )

  const delayOpenedGroup = useCallback(
    async (group: ControllerMixedGroup | undefined, shouldContinue?: () => boolean): Promise<void> => {
      if (!group) return
      if (shouldContinue && !shouldContinue()) return

      const plan = classifyOpenedGroupDelay(group)
      if (plan.mode === 'none') return

      if (plan.mode === 'timeout-only') {
        await runDelayTargets(plan.targets, {
          loadingProxyNames: plan.loadingProxyNames,
          logScope: 'open-group-timeout',
          shouldContinue
        })
        return
      }

      setGroupsDelaying([group.name], true)

      try {
        await mihomoGroupDelay(group.name, group.testUrl)
      } catch (error) {
        warnLog('[proxy-delay:open-group] failed', group.name, error)
      } finally {
        try {
          if (!shouldContinue || shouldContinue()) {
            await mutate(true)
          }
        } finally {
          setGroupsDelaying([group.name], false)
        }
      }
    },
    [mutate, runDelayTargets, setGroupsDelaying]
  )

  return {
    delaying,
    delayingProxies,
    runDelayTargets,
    onChangeProxy,
    onProxyDelay,
    onGroupDelay,
    delayOpenedGroup
  }
}
