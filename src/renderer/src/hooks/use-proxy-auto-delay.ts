import { useEffect } from 'react'
import { warnLog } from '@renderer/utils/logger'
import { getResolvedProxyTarget } from '@renderer/utils/proxy-delay'
import {
  normalizeDelayTestConcurrency,
  shouldAutoDelay,
  type ResolvedDelayTarget,
  type RunDelayTargetsOptions
} from './use-proxy-delay-runner'

const AUTO_DELAY_RETRY_MS = 5000
const AUTO_DELAY_MAX_ATTEMPTS = 3

function getCurrentSelectedDelayTargets(groups: ControllerMixedGroup[]): {
  targets: ResolvedDelayTarget[]
  loadingGroupNames: string[]
} {
  const targets = new Map<string, ResolvedDelayTarget>()
  const loadingGroupNames: string[] = []

  groups.forEach((group) => {
    const proxy = getResolvedProxyTarget(group)
    if (!proxy || !shouldAutoDelay(proxy, true)) return
    loadingGroupNames.push(group.name)
    if (!targets.has(proxy.name)) {
      targets.set(proxy.name, {
        proxyName: proxy.name,
        testUrl: group.testUrl
      })
    }
  })

  return {
    targets: Array.from(targets.values()),
    loadingGroupNames
  }
}

interface UseProxyAutoDelayProps {
  groupsRef: React.MutableRefObject<ControllerMixedGroup[]>
  autoDelayGroupSignature: string
  autoDelayTestOnShow: boolean
  delayTestConcurrencyRef: React.MutableRefObject<number>
  runDelayTargets: (
    targets: ResolvedDelayTarget[],
    options: RunDelayTargetsOptions
  ) => Promise<boolean>
}

export function useProxyAutoDelay({
  groupsRef,
  autoDelayGroupSignature,
  autoDelayTestOnShow,
  delayTestConcurrencyRef,
  runDelayTargets
}: UseProxyAutoDelayProps) {
  useEffect(() => {
    if (!autoDelayTestOnShow || groupsRef.current.length === 0) return

    let disposed = false
    let running = false
    let attempts = 0
    let initialCheckDone = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const canRun = (): boolean => !disposed && !document.hidden

    const schedule = (delay: number): void => {
      if (!canRun() || running || initialCheckDone || timer !== undefined) return
      timer = setTimeout(() => {
        timer = undefined
        void run().catch((error) => warnLog('[proxy-delay:auto] failed', error))
      }, delay)
    }

    const run = async (): Promise<void> => {
      if (!canRun() || running || initialCheckDone) return
      running = true
      let nextDelay: number | undefined
      const concurrency = Math.min(
        2,
        normalizeDelayTestConcurrency(delayTestConcurrencyRef.current)
      )

      try {
        const groups = groupsRef.current
        const { targets, loadingGroupNames } = getCurrentSelectedDelayTargets(groups)
        if (targets.length > 0) {
          const succeeded = await runDelayTargets(targets, {
            loadingGroupNames,
            logScope: 'auto',
            concurrency,
            shouldContinue: canRun
          })
          if (!canRun()) return
          attempts += 1
          if (!succeeded && attempts < AUTO_DELAY_MAX_ATTEMPTS) {
            nextDelay = AUTO_DELAY_RETRY_MS
            return
          }
        }
        initialCheckDone = true
      } finally {
        running = false
        if (nextDelay !== undefined) schedule(nextDelay)
      }
    }

    const handleVisibilityChange = (): void => {
      if (document.hidden) {
        clearTimeout(timer)
        timer = undefined
      } else {
        schedule(0)
      }
    }
    document.addEventListener('visibilitychange', handleVisibilityChange)

    void run().catch((error) => warnLog('[proxy-delay:auto] failed', error))

    return () => {
      disposed = true
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [
    autoDelayGroupSignature,
    autoDelayTestOnShow,
    runDelayTargets,
    delayTestConcurrencyRef,
    groupsRef
  ])
}
