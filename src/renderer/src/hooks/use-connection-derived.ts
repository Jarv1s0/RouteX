import { includesIgnoreCase } from '@renderer/utils/includes'
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import {
  DEFAULT_CONNECTION_QUICK_FILTER,
  getConnectionHideRule,
  type ConnectionNetworkFilter,
  type ConnectionQuickFilter,
  type ConnectionRouteFilter,
  type ConnectionTab
} from '@renderer/components/connections/shared'

const connectionSearchCache = new WeakMap<ControllerConnectionDetail, string>()
const CONNECTION_DERIVED_THROTTLE_MS = 500

function useThrottledValue<T>(value: T, intervalMs: number, resetKey: string): T {
  const [throttledValue, setThrottledValue] = useState(value)
  const latestValueRef = useRef(value)
  const lastUpdatedAtRef = useRef(0)
  const resetKeyRef = useRef(resetKey)
  const timerRef = useRef<number | null>(null)

  useEffect(() => {
    latestValueRef.current = value

    if (resetKeyRef.current !== resetKey) {
      resetKeyRef.current = resetKey
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current)
        timerRef.current = null
      }
      lastUpdatedAtRef.current = Date.now()
      setThrottledValue(value)
      return
    }

    const now = Date.now()
    const elapsed = now - lastUpdatedAtRef.current

    if (elapsed >= intervalMs) {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current)
        timerRef.current = null
      }

      lastUpdatedAtRef.current = now
      setThrottledValue(value)
      return
    }

    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
    }

    timerRef.current = window.setTimeout(() => {
      timerRef.current = null
      lastUpdatedAtRef.current = Date.now()
      setThrottledValue(latestValueRef.current)
    }, intervalMs - elapsed)

    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current)
        timerRef.current = null
      }
    }
  }, [intervalMs, resetKey, value])

  return throttledValue
}

function getConnectionSearchText(connection: ControllerConnectionDetail): string {
  const cached = connectionSearchCache.get(connection)
  if (cached) return cached

  const searchableText = [
    connection.metadata.process,
    connection.metadata.host,
    connection.metadata.destinationIP,
    connection.metadata.sourceIP,
    connection.chains?.[0],
    connection.rule,
    connection.rulePayload
  ]
    .filter(Boolean)
    .join(' ')

  connectionSearchCache.set(connection, searchableText)
  return searchableText
}

function matchesRouteFilter(
  connection: ControllerConnectionDetail,
  route: ConnectionRouteFilter
): boolean {
  if (route === 'all') return true
  const head = (connection.chains?.[0] || '').trim().toUpperCase()
  if (route === 'direct') {
    return head === 'DIRECT'
  }
  return Boolean(head) && head !== 'DIRECT' && head !== 'REJECT' && head !== 'REJECT-DROP'
}

function matchesNetworkFilter(
  connection: ControllerConnectionDetail,
  network: ConnectionNetworkFilter
): boolean {
  if (network === 'all') return true
  return (connection.metadata.network || '').toLowerCase() === network
}

function matchesQuickFilter(
  connection: ControllerConnectionDetail,
  quickFilter: ConnectionQuickFilter
): boolean {
  return (
    matchesRouteFilter(connection, quickFilter.route) &&
    matchesNetworkFilter(connection, quickFilter.network)
  )
}

export interface ConnectionQuickFilterCounts {
  route: Record<ConnectionRouteFilter, number>
  network: Record<ConnectionNetworkFilter, number>
}

interface DerivedConnectionsInput {
  activeConnections: ControllerConnectionDetail[]
  closedConnections: ControllerConnectionDetail[]
  tab: ConnectionTab
  filter: string
  quickFilter?: ConnectionQuickFilter
  showHidden: boolean
  hiddenRules: Set<string>
}

export interface DerivedConnectionsResult {
  filteredConnections: ControllerConnectionDetail[]
  totalCount: number
  quickFilterCounts: ConnectionQuickFilterCounts
  getConnectionById: (id: string) => ControllerConnectionDetail | undefined
}

export function useDerivedConnections({
  activeConnections,
  closedConnections,
  tab,
  filter,
  quickFilter = DEFAULT_CONNECTION_QUICK_FILTER,
  showHidden,
  hiddenRules
}: DerivedConnectionsInput): DerivedConnectionsResult {
  const deferredFilter = useDeferredValue(filter)
  const sourceConnections = tab === 'active' ? activeConnections : closedConnections
  const throttledSourceConnections = useThrottledValue(
    sourceConnections,
    CONNECTION_DERIVED_THROTTLE_MS,
    tab
  )

  const visibleConnections = useMemo(() => {
    if (showHidden || hiddenRules.size === 0) {
      return throttledSourceConnections
    }
    return throttledSourceConnections.filter((connection) => {
      return !hiddenRules.has(getConnectionHideRule(connection))
    })
  }, [hiddenRules, showHidden, throttledSourceConnections])

  const quickFilterCounts = useMemo<ConnectionQuickFilterCounts>(() => {
    const routeCounts: Record<ConnectionRouteFilter, number> = { all: 0, proxy: 0, direct: 0 }
    const networkCounts: Record<ConnectionNetworkFilter, number> = { all: 0, tcp: 0, udp: 0 }

    for (const connection of visibleConnections) {
      if (matchesNetworkFilter(connection, quickFilter.network)) {
        routeCounts.all += 1
        if (matchesRouteFilter(connection, 'proxy')) routeCounts.proxy += 1
        if (matchesRouteFilter(connection, 'direct')) routeCounts.direct += 1
      }
      if (matchesRouteFilter(connection, quickFilter.route)) {
        networkCounts.all += 1
        if (matchesNetworkFilter(connection, 'tcp')) networkCounts.tcp += 1
        if (matchesNetworkFilter(connection, 'udp')) networkCounts.udp += 1
      }
    }

    return { route: routeCounts, network: networkCounts }
  }, [quickFilter.network, quickFilter.route, visibleConnections])

  const searchedConnections = useMemo(() => {
    const isDefaultQuickFilter = quickFilter.route === 'all' && quickFilter.network === 'all'
    if (deferredFilter === '' && isDefaultQuickFilter) {
      return visibleConnections
    }
    return visibleConnections.filter((connection) => {
      if (!matchesQuickFilter(connection, quickFilter)) {
        return false
      }
      if (deferredFilter === '') {
        return true
      }
      return includesIgnoreCase(getConnectionSearchText(connection), deferredFilter)
    })
  }, [deferredFilter, quickFilter, visibleConnections])

  const getConnectionById = useCallback(
    (id: string) => {
      return (
        activeConnections.find((connection) => connection.id === id) ||
        closedConnections.find((connection) => connection.id === id)
      )
    },
    [activeConnections, closedConnections]
  )

  return {
    filteredConnections: searchedConnections,
    totalCount: visibleConnections.length,
    quickFilterCounts,
    getConnectionById
  }
}
