import { notifyError } from '@renderer/utils/notify'
import { useAppConfig } from '@renderer/hooks/use-app-config'
import { useConnectionsStore } from '@renderer/store/use-connections-store'
import { useControledMihomoConfig } from '@renderer/hooks/use-controled-mihomo-config'
import { mihomoCloseAllConnections, mihomoCloseConnection } from '@renderer/api/mihomo'
import { useCallback, useEffect, useState } from 'react'
import {
  INITIAL_VISIBLE_RANGE,
  type ConnectionOrderBy,
  type ConnectionTab,
  type ConnectionViewMode,
  type VisibleRange
} from '@renderer/components/connections/shared'

export interface ConnectionViewState {
  // config-derived
  findProcessMode: string
  connectionDirection: 'asc' | 'desc'
  connectionOrderBy: ConnectionOrderBy
  displayIcon: boolean
  displayAppName: boolean
  patchAppConfig: (patch: Partial<AppConfig>) => Promise<void>

  // store
  activeCount: number
  closedCount: number
  isPaused: boolean
  setPaused: (paused: boolean) => void
  trashClosedConnection: (id: string) => void
  trashAllClosedConnections: () => void

  // local view state
  filter: string
  tab: ConnectionTab
  viewMode: ConnectionViewMode
  visibleRange: VisibleRange
  hiddenRules: Set<string>
  showHidden: boolean
  timeRefreshTrigger: number

  // setters
  setFilter: React.Dispatch<React.SetStateAction<string>>
  setShowHidden: React.Dispatch<React.SetStateAction<boolean>>
  setViewMode: React.Dispatch<React.SetStateAction<ConnectionViewMode>>

  // actions
  closeConnection: (id: string) => void
  closeConnections: (ids: string[]) => Promise<void>
  closeAllConnections: () => void
  updateHiddenRules: (updater: (rules: Set<string>) => Set<string>) => void
  handleTabChange: (tab: ConnectionTab) => void
  handleVisibleRangeChange: (range: VisibleRange) => void
  handleOrderByChange: (orderBy: ConnectionOrderBy) => Promise<void>
  handleDirectionToggle: () => Promise<void>
  resetVisibleRange: () => void
}

const CLOSE_CONNECTIONS_CONCURRENCY = 6

export function useConnectionViewState(): ConnectionViewState {
  const { controledMihomoConfig } = useControledMihomoConfig()
  const { 'find-process-mode': findProcessMode = 'always' } = controledMihomoConfig || {}
  const { appConfig, patchAppConfig } = useAppConfig()
  const {
    connectionDirection = 'asc',
    connectionOrderBy = 'time',
    displayIcon = true,
    displayAppName = true
  } = appConfig || {}

  const activeCount = useConnectionsStore((state) => state.connectionCount)
  const closedCount = useConnectionsStore((state) => state.closedConnections.length)
  const trashClosedConnection = useConnectionsStore((state) => state.trashClosedConnection)
  const trashAllClosedConnections = useConnectionsStore((state) => state.trashAllClosedConnections)
  const isPaused = useConnectionsStore((state) => state.isPaused)
  const setPaused = useConnectionsStore((state) => state.setPaused)

  const [filter, setFilter] = useState('')
  const [tab, setTab] = useState<ConnectionTab>('active')
  const [viewMode, setViewMode] = useState<ConnectionViewMode>('list')
  const [visibleRange, setVisibleRange] = useState<VisibleRange>(INITIAL_VISIBLE_RANGE)
  const [hiddenRules, setHiddenRules] = useState<Set<string>>(() => {
    try {
      const saved = localStorage.getItem('hiddenConnectionRules')
      return saved ? new Set(JSON.parse(saved)) : new Set()
    } catch {
      return new Set()
    }
  })
  const [showHidden, setShowHidden] = useState(false)
  const [timeRefreshTrigger, setTimeRefreshTrigger] = useState(0)

  // 时间刷新驱动（仅活跃连接页且窗口可见时每分钟触发一次，用于更新连接时长显示）
  useEffect(() => {
    if (tab !== 'active') return

    const bumpTrigger = (): void => {
      if (!document.hidden) {
        setTimeRefreshTrigger((v) => v + 1)
      }
    }

    const timer = setInterval(bumpTrigger, 60000)
    document.addEventListener('visibilitychange', bumpTrigger)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', bumpTrigger)
    }
  }, [tab])

  const closeAllConnections = useCallback((): void => {
    if (tab === 'active') {
      void mihomoCloseAllConnections()
      return
    }
    trashAllClosedConnections()
  }, [tab, trashAllClosedConnections])

  const closeConnection = useCallback(
    (id: string): void => {
      if (tab === 'active') {
        void mihomoCloseConnection(id).catch(() => undefined)
        return
      }
      trashClosedConnection(id)
    },
    [tab, trashClosedConnection]
  )

  const closeConnections = useCallback(
    async (ids: string[]): Promise<void> => {
      if (ids.length === 0) return
      if (tab !== 'active') {
        ids.forEach((id) => trashClosedConnection(id))
        return
      }

      let nextIndex = 0
      const workerCount = Math.min(CLOSE_CONNECTIONS_CONCURRENCY, ids.length)
      await Promise.all(
        Array.from({ length: workerCount }, async () => {
          while (nextIndex < ids.length) {
            const id = ids[nextIndex]
            nextIndex += 1
            await mihomoCloseConnection(id).catch(() => undefined)
          }
        })
      )
    },
    [tab, trashClosedConnection]
  )

  const updateHiddenRules = useCallback((updater: (rules: Set<string>) => Set<string>) => {
    setHiddenRules((previousRules) => {
      const nextRules = updater(previousRules)
      localStorage.setItem('hiddenConnectionRules', JSON.stringify(Array.from(nextRules)))
      return nextRules
    })
  }, [])

  const resetVisibleRange = useCallback(() => {
    setVisibleRange(INITIAL_VISIBLE_RANGE)
  }, [])

  const handleTabChange = useCallback((nextTab: ConnectionTab) => {
    setTab(nextTab)
  }, [])

  const handleVisibleRangeChange = useCallback((range: VisibleRange) => {
    setVisibleRange(range)
  }, [])

  const handleOrderByChange = useCallback(
    async (orderBy: ConnectionOrderBy) => {
      try {
        await patchAppConfig({
          connectionOrderBy: orderBy,
          connectionTableSorting: [{ id: orderBy, desc: connectionDirection === 'desc' }]
        })
      } catch (error) {
        notifyError(error)
      }
    },
    [patchAppConfig, connectionDirection]
  )

  const handleDirectionToggle = useCallback(async () => {
    try {
      await patchAppConfig({
        connectionDirection: connectionDirection === 'asc' ? 'desc' : 'asc',
        connectionTableSorting: [
          { id: connectionOrderBy, desc: connectionDirection !== 'desc' },
          ...(appConfig?.connectionTableSorting?.slice(1) || [])
        ]
      })
    } catch (error) {
      notifyError(error)
    }
  }, [connectionDirection, connectionOrderBy, appConfig?.connectionTableSorting, patchAppConfig])

  const rangeSource = JSON.stringify([
    tab,
    viewMode,
    filter,
    connectionOrderBy,
    connectionDirection,
    appConfig?.connectionTableSorting
  ])
  const [previousRangeSource, setPreviousRangeSource] = useState(rangeSource)
  if (previousRangeSource !== rangeSource) {
    setPreviousRangeSource(rangeSource)
    setVisibleRange(INITIAL_VISIBLE_RANGE)
  }

  return {
    findProcessMode,
    connectionDirection,
    connectionOrderBy,
    displayIcon,
    displayAppName,
    patchAppConfig,
    activeCount,
    closedCount,
    isPaused,
    setPaused,
    trashClosedConnection,
    trashAllClosedConnections,
    filter,
    tab,
    viewMode,
    visibleRange,
    hiddenRules,
    showHidden,
    timeRefreshTrigger,
    setFilter,
    setShowHidden,
    setViewMode,
    closeConnection,
    closeConnections,
    closeAllConnections,
    updateHiddenRules,
    handleTabChange,
    handleVisibleRangeChange,
    handleOrderByChange,
    handleDirectionToggle,
    resetVisibleRange
  }
}
