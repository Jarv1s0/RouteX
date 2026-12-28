import React, { useState, useEffect, useCallback, useMemo } from 'react'
import { useConnectionsStore } from '@renderer/store/use-connections-store'
import { useDerivedConnections } from '@renderer/hooks/use-connection-derived'
import { useResourceQueue } from '@renderer/hooks/use-resource-queue'
import { isMihomoProcessPath } from '@renderer/utils/mihomo-process'
import {
  DEFAULT_CONNECTION_QUICK_FILTER,
  RESOURCE_PRELOAD_BUFFER,
  getConnectionHideRule,
  type ConnectionQuickFilter
} from '@renderer/components/connections/shared'
import { useI18n } from '@renderer/i18n'
import { CirclePlus } from 'lucide-react'

import ConnectionDetailModal from '@renderer/components/connections/connection-detail-modal'
import CreateRuleModal from '@renderer/components/connections/create-rule-modal'
import ConnectionsContent from '@renderer/components/connections/connections-content'
import ConnectionsToolbar from '@renderer/components/connections/connections-toolbar'
import { CustomContextMenu, ContextMenuItem } from '@renderer/components/ui/custom-context-menu'
import { useConnectionViewState } from '@renderer/hooks/use-connection-view-state'
import { useConnectionTable } from '@renderer/hooks/use-connection-table'

const ConnectionsListContainer = React.memo(function ConnectionsListContainer() {
  const { t } = useI18n()
  const viewState = useConnectionViewState()
  const {
    tab,
    viewMode,
    filter,
    showHidden,
    hiddenRules,
    connectionDirection,
    connectionOrderBy,
    displayIcon,
    displayAppName,
    findProcessMode,
    timeRefreshTrigger,
    visibleRange,
    closeConnection,
    closeConnections,
    closeAllConnections,
    updateHiddenRules,
    handleVisibleRangeChange,
    handleOrderByChange,
    handleDirectionToggle,
    activeCount,
    closedCount,
    isPaused,
    setFilter,
    setShowHidden,
    setViewMode,
    setPaused,
    handleTabChange
  } = viewState

  const sourceConnections = useConnectionsStore((state) =>
    tab === 'active' ? state.activeConnections : state.closedConnections
  )

  const getConnectionById = useCallback((id: string) => {
    const state = useConnectionsStore.getState()
    return (
      state.activeConnections.find((connection) => connection.id === id) ||
      state.closedConnections.find((connection) => connection.id === id)
    )
  }, [])

  const [quickFilter, setQuickFilter] = useState<ConnectionQuickFilter>(
    DEFAULT_CONNECTION_QUICK_FILTER
  )

  const {
    filteredConnections: searchedConnections,
    totalCount,
    quickFilterCounts
  } = useDerivedConnections({
    connections: sourceConnections,
    tab,
    filter,
    quickFilter,
    showHidden,
    hiddenRules
  })
  const table = useConnectionTable(searchedConnections)
  const rows = table.getRowModel().rows
  const filteredConnections = useMemo(() => rows.map((row) => row.original), [rows])

  const handleBulkAction = useCallback(() => {
    if (filter === '' && quickFilter.route === 'all' && quickFilter.network === 'all') {
      closeAllConnections()
      return
    }

    void closeConnections(filteredConnections.map((connection) => connection.id))
  }, [
    filter,
    quickFilter.network,
    quickFilter.route,
    closeAllConnections,
    filteredConnections,
    closeConnections
  ])

  const hideConnection = useCallback(
    (id: string) => {
      const connection = getConnectionById(id)
      if (!connection) return

      const hideRule = getConnectionHideRule(connection)
      updateHiddenRules((previousRules) => new Set([...previousRules, hideRule]))
    },
    [getConnectionById, updateHiddenRules]
  )

  const unhideConnection = useCallback(
    (id: string) => {
      const connection = getConnectionById(id)
      if (!connection) return

      const hideRule = getConnectionHideRule(connection)
      updateHiddenRules((previousRules) => {
        const nextRules = new Set(previousRules)
        nextRules.delete(hideRule)
        return nextRules
      })
    },
    [getConnectionById, updateHiddenRules]
  )

  const clearAllHidden = useCallback((): void => {
    updateHiddenRules(() => new Set())
    localStorage.removeItem('hiddenConnectionRules')
  }, [updateHiddenRules])

  const { iconMap, appNameCache, firstItemRefreshTrigger, loadIcon, loadAppName } =
    useResourceQueue(
      displayIcon,
      displayAppName,
      findProcessMode,
      filteredConnections[0]?.metadata?.processPath
    )

  const iconLoadPlan = useMemo(() => {
    const visiblePaths = new Set<string>()
    const preloadPaths = new Set<string>()

    const visibleStart = Math.max(0, visibleRange.startIndex)
    const visibleEnd = Math.min(filteredConnections.length, visibleRange.endIndex + 1)
    const preloadStart = Math.max(0, visibleStart - RESOURCE_PRELOAD_BUFFER)
    const preloadEnd = Math.min(filteredConnections.length, visibleEnd + RESOURCE_PRELOAD_BUFFER)

    filteredConnections.slice(visibleStart, visibleEnd).forEach((connection) => {
      const processPath = connection.metadata.processPath || ''
      if (processPath && !isMihomoProcessPath(processPath)) {
        visiblePaths.add(processPath)
      }
    })

    filteredConnections.slice(preloadStart, preloadEnd).forEach((connection) => {
      const processPath = connection.metadata.processPath || ''
      if (!processPath || isMihomoProcessPath(processPath) || visiblePaths.has(processPath)) {
        return
      }

      preloadPaths.add(processPath)
    })

    return {
      visiblePaths: Array.from(visiblePaths),
      preloadPaths: Array.from(preloadPaths)
    }
  }, [filteredConnections, visibleRange])

  useEffect(() => {
    const canLoadIcons = displayIcon && findProcessMode !== 'off'
    if (!canLoadIcons && !displayAppName) return

    iconLoadPlan.visiblePaths.forEach((path) => {
      if (!path) return
      if (canLoadIcons) {
        loadIcon(path, true)
      }
      if (displayAppName) {
        loadAppName(path)
      }
    })

    iconLoadPlan.preloadPaths.forEach((path) => {
      if (!path) return
      if (canLoadIcons) {
        loadIcon(path, false)
      }
      if (displayAppName) {
        loadAppName(path)
      }
    })
  }, [
    displayAppName,
    displayIcon,
    filteredConnections,
    findProcessMode,
    iconLoadPlan,
    loadAppName,
    loadIcon,
    visibleRange
  ])

  // Modals and contextual states
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false)
  const [isCreateRuleModalOpen, setIsCreateRuleModalOpen] = useState(false)
  const [selected, setSelected] = useState<ControllerConnectionDetail>()
  const [createRuleConnection, setCreateRuleConnection] = useState<ControllerConnectionDetail>()
  const [contextConnection, setContextConnection] = useState<ControllerConnectionDetail>()
  const handleContextMenu = useCallback((connection: ControllerConnectionDetail) => {
    setContextConnection(connection)
  }, [])

  const handleCreateRule = useCallback((connection: ControllerConnectionDetail) => {
    setCreateRuleConnection(connection)
    setIsCreateRuleModalOpen(true)
  }, [])

  useEffect(() => {
    if (!selected) return

    const latestSelected = getConnectionById(selected.id)
    if (latestSelected && latestSelected !== selected) {
      setSelected(latestSelected)
    }
  }, [getConnectionById, selected, sourceConnections])

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      {isDetailModalOpen && selected && (
        <ConnectionDetailModal
          onClose={() => setIsDetailModalOpen(false)}
          connection={selected}
          onCreateRule={(connection) => {
            setIsDetailModalOpen(false)
            handleCreateRule(connection)
          }}
          onDisconnect={
            tab === 'active'
              ? (id) => {
                  closeConnection(id)
                  setIsDetailModalOpen(false)
                }
              : undefined
          }
        />
      )}

      {isCreateRuleModalOpen && createRuleConnection && (
        <CreateRuleModal
          connection={createRuleConnection}
          onClose={() => setIsCreateRuleModalOpen(false)}
        />
      )}

      <ConnectionsToolbar
        activeCount={activeCount}
        closedCount={closedCount}
        filteredCount={filteredConnections.length}
        totalCount={totalCount}
        tab={tab}
        viewMode={viewMode}
        filter={filter}
        quickFilter={quickFilter}
        quickFilterCounts={quickFilterCounts}
        connectionOrderBy={connectionOrderBy}
        connectionDirection={connectionDirection}
        isPaused={isPaused}
        showHidden={showHidden}
        hiddenRulesCount={hiddenRules.size}
        setFilter={setFilter}
        setQuickFilter={setQuickFilter}
        setViewMode={setViewMode}
        setPaused={setPaused}
        setShowHidden={setShowHidden}
        onTabChange={handleTabChange}
        onOrderByChange={handleOrderByChange}
        onDirectionToggle={handleDirectionToggle}
        onBulkAction={handleBulkAction}
        onClearAllHidden={clearAllHidden}
      />

      <CustomContextMenu
        items={
          <ContextMenuItem
            disabled={!contextConnection}
            onSelect={() => {
              if (contextConnection) handleCreateRule(contextConnection)
            }}
          >
            <CirclePlus className="text-[14px] text-primary" />
            {t('page.connections.createRule')}
          </ContextMenuItem>
        }
      >
        <div
          className="flex-1 min-h-0 flex flex-col overflow-hidden"
          onContextMenuCapture={() => setContextConnection(undefined)}
        >
          <ConnectionsContent
            table={table}
            tab={tab}
            viewMode={viewMode}
            filteredConnections={filteredConnections}
            selected={selected}
            displayIcon={displayIcon}
            displayAppName={displayAppName}
            findProcessMode={findProcessMode}
            iconMap={iconMap}
            appNameCache={appNameCache}
            hiddenRules={hiddenRules}
            timeRefreshTrigger={timeRefreshTrigger}
            firstItemRefreshTrigger={firstItemRefreshTrigger}
            setSelected={setSelected}
            setIsDetailModalOpen={setIsDetailModalOpen}
            closeConnection={closeConnection}
            hideConnection={hideConnection}
            unhideConnection={unhideConnection}
            handleContextMenu={handleContextMenu}
            handleVisibleRangeChange={handleVisibleRangeChange}
          />
        </div>
      </CustomContextMenu>
    </div>
  )
})

export default ConnectionsListContainer
