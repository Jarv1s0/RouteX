import { Button } from '@heroui/react'
import {
  DndContext,
  DragOverlay,
  closestCenter,
  defaultDropAnimationSideEffects,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
  type DropAnimation,
  type Modifier
} from '@dnd-kit/core'
import {
  SortableContext,
  sortableKeyboardCoordinates,
  rectSortingStrategy,
  verticalListSortingStrategy
} from '@dnd-kit/sortable'
import type { Transform } from '@dnd-kit/utilities'
import BasePage from '@renderer/components/base/base-page'
import EmptyState from '@renderer/components/base/empty-state'
import { useAppConfig } from '@renderer/hooks/use-app-config'
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { VirtuosoHandle } from 'react-virtuoso'
import GroupNodesPanel from '@renderer/components/proxies/group-nodes-panel'
import ProxyItem from '@renderer/components/proxies/proxy-item'
import ProxySettingModal from '@renderer/components/proxies/proxy-setting-modal'
import { Link, SlidersHorizontal, Zap } from 'lucide-react'
import { useGroups } from '@renderer/hooks/use-groups'
import { useControledMihomoConfig } from '@renderer/hooks/use-controled-mihomo-config'
import {
  ProxyGroupCard,
  ProxyGroupCardOverlay,
  getGroupStatusDotClass
} from '@renderer/components/proxies/proxy-group-card'
import { ProxyCardSkeleton } from '@renderer/components/base/skeleton'
import { useI18n } from '@renderer/i18n'
import {
  ProxyNodeItem,
  reorderGroupOrder,
  useProxyListModel
} from '@renderer/hooks/use-proxy-list-model'
import { useProxyDelayRunner } from '@renderer/hooks/use-proxy-delay-runner'
import { useProxyAutoDelay } from '@renderer/hooks/use-proxy-auto-delay'
import { getResolvedProxyTarget } from '@renderer/utils/proxy-delay'
import { notifyError } from '@renderer/utils/notify'
import { DEFAULT_DELAY_TEST_CONCURRENCY } from '@shared/defaults/app'

const PUSH_DRAWER_BREAKPOINT = 620
const TWO_COLUMN_GRID_MIN_WIDTH = 560
const DRAWER_EXIT_DURATION_MS = 180
const DRAWER_TRANSITION_BASE =
  'transition-[transform,translate,scale,opacity] ease-[cubic-bezier(0.22,1,0.36,1)] will-change-[transform,translate,scale,opacity] transform-gpu motion-reduce:transition-none'

export function constrainGroupDragTransform(
  transform: Transform,
  draggingNodeRect: { left: number; right: number; width: number } | null,
  containerRect: { left: number; right: number; width: number } | null,
  isSingleColumn: boolean
): Transform {
  if (isSingleColumn) {
    return { ...transform, x: 0 }
  }
  if (!draggingNodeRect || !containerRect) {
    return transform
  }
  const minX = containerRect.left - draggingNodeRect.left
  const maxX = containerRect.right - draggingNodeRect.right
  if (minX > maxX) {
    return { ...transform, x: 0 }
  }
  return {
    ...transform,
    x: Math.min(Math.max(transform.x, minX), maxX)
  }
}

function isGridSingleColumn(
  gridEl: HTMLElement | null,
  draggingWidth?: number,
  containerWidth?: number
): boolean {
  if (gridEl && typeof window !== 'undefined') {
    const columns = window.getComputedStyle(gridEl).gridTemplateColumns.trim()
    if (columns && !columns.includes('repeat(')) {
      const tracks = columns.split(/\s+/).filter(Boolean)
      if (tracks.length > 0) {
        return tracks.length <= 1
      }
    }
  }
  if (draggingWidth && containerWidth) {
    return containerWidth < draggingWidth * 1.8
  }
  return false
}

const GROUP_DROP_ANIMATION: DropAnimation = {
  duration: 220,
  easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
  sideEffects: defaultDropAnimationSideEffects({
    styles: {
      active: {
        opacity: '0'
      }
    }
  })
}

interface DrawerSnapshot {
  group: ControllerMixedGroup
  chunks: ProxyNodeItem[][]
  showSearch: boolean
  searchQuery: string
}

function isProxyItemDelaying(
  proxy: ProxyNodeItem,
  delayingProxies: Record<string, number>
): boolean {
  if ((delayingProxies[proxy.name] ?? 0) > 0) return true
  const target = 'now' in proxy ? getResolvedProxyTarget(proxy) : undefined
  return Boolean(target && (delayingProxies[target.name] ?? 0) > 0)
}

interface ProxyRowChunkProps {
  proxies: ProxyNodeItem[]
  group: ControllerMixedGroup
  isAuto: boolean
  inDrawer?: boolean
  chunkSize: number
  delayVersion: string
  delayingProxies: Record<string, number>
  mutate: () => void
  onProxyDelay: (proxy: string, url?: string) => Promise<void>
  onChangeProxy: (group: string, proxy: string) => Promise<void>
  proxyDisplayLayout: 'hidden' | 'single' | 'double'
}

const ProxyRowChunk = memo(
  ({
    proxies,
    group,
    isAuto,
    inDrawer = false,
    chunkSize,
    delayVersion,
    delayingProxies,
    mutate,
    onProxyDelay,
    onChangeProxy,
    proxyDisplayLayout
  }: ProxyRowChunkProps) => {
    return (
      <div
        style={!isAuto ? { gridTemplateColumns: `repeat(${chunkSize}, minmax(0, 1fr))` } : {}}
        className={`w-full grid ${
          isAuto
            ? inDrawer
              ? 'grid-cols-[repeat(auto-fill,minmax(175px,1fr))]'
              : 'grid-cols-[repeat(auto-fill,minmax(190px,1fr))]'
            : ''
        } gap-2 px-2 pt-2 pb-1`}
      >
        {proxies.map((proxy, i) => {
          if (!proxy) return null
          return (
            <ProxyItem
              key={proxy.name}
              mutateProxies={mutate}
              onProxyDelay={onProxyDelay}
              onSelect={onChangeProxy}
              proxy={proxy}
              group={group}
              delayVersion={delayVersion}
              delaying={isProxyItemDelaying(proxy, delayingProxies)}
              proxyDisplayLayout={proxyDisplayLayout}
              selected={proxy.name === group.now}
              index={i}
            />
          )
        })}
      </div>
    )
  },
  (prev, next) => {
    if (prev.isAuto !== next.isAuto) return false
    if (prev.inDrawer !== next.inDrawer) return false
    if (prev.chunkSize !== next.chunkSize) return false
    if (prev.delayVersion !== next.delayVersion) return false
    if (prev.proxyDisplayLayout !== next.proxyDisplayLayout) return false
    if (prev.group.now !== next.group.now) return false
    if (prev.group.name !== next.group.name) return false
    if (prev.proxies.length !== next.proxies.length) return false

    for (let i = 0; i < prev.proxies.length; i++) {
      const p1 = prev.proxies[i]
      const p2 = next.proxies[i]
      if (p1.name !== p2.name) return false
      if (p1.type !== p2.type) return false

      const d1 = p1.history?.length ? p1.history[p1.history.length - 1].delay : -1
      const d2 = p2.history?.length ? p2.history[p2.history.length - 1].delay : -1
      if (d1 !== d2) return false

      const p1Now = 'now' in p1 ? p1.now : undefined
      const p2Now = 'now' in p2 ? p2.now : undefined
      if (p1Now !== p2Now) return false

      const p1ChildrenCount = 'all' in p1 && Array.isArray(p1.all) ? p1.all.length : -1
      const p2ChildrenCount = 'all' in p2 && Array.isArray(p2.all) ? p2.all.length : -1
      if (p1ChildrenCount !== p2ChildrenCount) return false

      if (
        isProxyItemDelaying(p1, prev.delayingProxies) !==
        isProxyItemDelaying(p2, next.delayingProxies)
      ) {
        return false
      }
    }

    return true
  }
)

ProxyRowChunk.displayName = 'ProxyRowChunk'

const Proxies: React.FC = () => {
  const { t } = useI18n()
  const { controledMihomoConfig } = useControledMihomoConfig()
  const { mode = 'rule' } = controledMihomoConfig || {}
  const { groups: allGroups = [], mutate, isLoading } = useGroups()
  const { appConfig, patchAppConfig } = useAppConfig()
  const {
    proxyDisplayLayout = 'double',
    proxyDisplayOrder = 'default',
    autoCloseConnection = true,
    proxyCols = 'auto',
    groupOrder = [],
    autoDelayTestOnShow = true,
    delayTestConcurrency = DEFAULT_DELAY_TEST_CONCURRENCY
  } = appConfig || {}

  const [activeGroupName, setActiveGroupName] = useState<string | null>(null)
  const [closingGroup, setClosingGroup] = useState<ControllerMixedGroup | null>(null)
  const [drawerEntered, setDrawerEntered] = useState(false)
  const [canPushDrawer, setCanPushDrawer] = useState(true)
  const [splitContainerWidth, setSplitContainerWidth] = useState(0)
  const [showDrawerSearch, setShowDrawerSearch] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [hideTimeout, setHideTimeout] = useState(false)
  const [isSettingModalOpen, setIsSettingModalOpen] = useState(false)
  const [draggingGroupName, setDraggingGroupName] = useState<string | null>(null)
  const [optimisticGroupOrder, setOptimisticGroupOrder] = useState<string[] | null>(null)
  const virtuosoRef = useRef<VirtuosoHandle>(null)
  const splitContainerRef = useRef<HTMLDivElement>(null)
  const scrollContainerRef = useRef<HTMLDivElement>(null)
  const groupGridRef = useRef<HTMLDivElement>(null)
  const drawerSearchInputRef = useRef<HTMLInputElement>(null)
  const activeGroupNameRef = useRef<string | null>(activeGroupName)
  activeGroupNameRef.current = activeGroupName
  const openedGroupDelaySeqRef = useRef(0)
  const pageActiveRef = useRef(true)
  const lastDrawerSnapshotRef = useRef<DrawerSnapshot | null>(null)

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 5
      }
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates
    })
  )

  if (
    optimisticGroupOrder &&
      groupOrder.length === optimisticGroupOrder.length &&
      groupOrder.every((name, index) => name === optimisticGroupOrder[index])
  ) {
    setOptimisticGroupOrder(null)
  }

  const effectiveGroupOrder = optimisticGroupOrder ?? groupOrder

  const {
    renderGroups,
    activeGroup,
    detailGroup,
    delayVersion,
    proxyGroupMetrics,
    autoDelayGroupSignature,
    chunkSize,
    proxyChunks
  } = useProxyListModel({
    mode,
    allGroups,
    groupOrder: effectiveGroupOrder,
    proxyDisplayOrder,
    proxyCols,
    activeGroupName,
    searchQuery,
    hideTimeout
  })

  const {
    delaying,
    delayingProxies,
    runDelayTargets,
    onChangeProxy,
    onProxyDelay,
    onGroupDelay,
    delayOpenedGroup
  } = useProxyDelayRunner({
    mutate,
    autoCloseConnection,
    delayTestConcurrency
  })

  const groupsRef = useRef(renderGroups)
  groupsRef.current = renderGroups
  const delayTestConcurrencyRef = useRef(delayTestConcurrency)
  delayTestConcurrencyRef.current = delayTestConcurrency

  useProxyAutoDelay({
    groupsRef,
    autoDelayGroupSignature,
    autoDelayTestOnShow,
    delayTestConcurrencyRef,
    runDelayTargets
  })

  const isSingleGroupMode = renderGroups.length === 1
  const drawerGroup = isSingleGroupMode ? null : (activeGroup ?? closingGroup)
  const isDrawerOpen = Boolean(!isSingleGroupMode && activeGroup)
  const isVisualDrawerEntered = Boolean(isDrawerOpen && drawerEntered)

  if (isDrawerOpen && activeGroup) {
    lastDrawerSnapshotRef.current = {
      group: activeGroup,
      chunks: proxyChunks,
      showSearch: showDrawerSearch,
      searchQuery
    }
  }

  const drawerChunks = isDrawerOpen ? proxyChunks : (lastDrawerSnapshotRef.current?.chunks ?? [])
  const drawerShowSearch = isDrawerOpen
    ? showDrawerSearch
    : (lastDrawerSnapshotRef.current?.showSearch ?? false)
  const drawerSearchQuery = isDrawerOpen
    ? searchQuery
    : (lastDrawerSnapshotRef.current?.searchQuery ?? '')

  useEffect(() => {
    const el = splitContainerRef.current
    if (!el || typeof ResizeObserver === 'undefined') return

    const updateWidth = (width: number): void => {
      if (width <= 0) return
      setSplitContainerWidth(width)
      setCanPushDrawer(width >= PUSH_DRAWER_BREAKPOINT)
    }

    updateWidth(el.clientWidth)
    const observer = new ResizeObserver((entries) => {
      updateWidth(entries[0]?.contentRect.width ?? el.clientWidth)
    })
    observer.observe(el)

    return () => observer.disconnect()
  }, [mode, isLoading, renderGroups.length])

  useEffect(() => {
    if (isSingleGroupMode || !activeGroup) {
      // eslint-disable-next-line @eslint-react/set-state-in-effect -- Reset the CSS entry state before retaining the drawer snapshot for its exit animation.
      setDrawerEntered(false)
      const timer = window.setTimeout(() => {
        lastDrawerSnapshotRef.current = null
        setClosingGroup(null)
      }, DRAWER_EXIT_DURATION_MS)
      return () => window.clearTimeout(timer)
    }

    // eslint-disable-next-line @eslint-react/set-state-in-effect -- Preserve the current group throughout the double-RAF entry and timed exit.
    setClosingGroup(activeGroup)
    let frame2 = 0
    const frame1 = window.requestAnimationFrame(() => {
      frame2 = window.requestAnimationFrame(() => {
        setDrawerEntered(true)
      })
    })
    return () => {
      window.cancelAnimationFrame(frame1)
      window.cancelAnimationFrame(frame2)
    }
  }, [activeGroup, isSingleGroupMode])

  if (activeGroupName && !activeGroup && !isSingleGroupMode) {
    setActiveGroupName(null)
  }

  useEffect(() => {
    pageActiveRef.current = true
    return () => {
      pageActiveRef.current = false
      openedGroupDelaySeqRef.current += 1
    }
  }, [])

  const closeDrawer = useCallback(() => {
    openedGroupDelaySeqRef.current += 1
    activeGroupNameRef.current = null
    setActiveGroupName(null)
    setShowDrawerSearch(false)
    setSearchQuery('')
  }, [])

  const handleGridBackdropClick = useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      if (!isDrawerOpen) return
      const target = event.target as HTMLElement | null
      if (target?.closest('[data-proxy-group-card="true"]')) {
        return
      }
      closeDrawer()
    },
    [isDrawerOpen, closeDrawer]
  )

  useEffect(() => {
    if (!showDrawerSearch || !isDrawerOpen) return
    const frameId = window.requestAnimationFrame(() => {
      drawerSearchInputRef.current?.focus()
    })
    return () => window.cancelAnimationFrame(frameId)
  }, [showDrawerSearch, isDrawerOpen])

  useEffect(() => {
    if (!isDrawerOpen) return
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        if (showDrawerSearch || searchQuery) {
          setSearchQuery('')
          setShowDrawerSearch(false)
          return
        }
        closeDrawer()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isDrawerOpen, showDrawerSearch, searchQuery, closeDrawer])

  const handleOpenGroup = useCallback(
    (groupName: string) => {
    if (activeGroupNameRef.current === groupName) {
      closeDrawer()
      return
    }
    const requestSeq = ++openedGroupDelaySeqRef.current
    activeGroupNameRef.current = groupName
    setActiveGroupName(groupName)
    setShowDrawerSearch(false)
    setSearchQuery('')
    virtuosoRef.current?.scrollTo({ top: 0 })
    if (autoDelayTestOnShow) {
      const group = groupsRef.current.find((item) => item.name === groupName)
      void delayOpenedGroup(
        group,
        () => pageActiveRef.current && openedGroupDelaySeqRef.current === requestSeq
      )
    }
    },
    [autoDelayTestOnShow, closeDrawer, delayOpenedGroup]
  )

  const handleCycleSortOrder = useCallback(() => {
    const orderSequence: Array<'default' | 'delay' | 'name'> = ['default', 'delay', 'name']
    const currentIndex = orderSequence.indexOf(
      proxyDisplayOrder as 'default' | 'delay' | 'name'
    )
    const nextOrder = orderSequence[(currentIndex + 1) % orderSequence.length]
    patchAppConfig({ proxyDisplayOrder: nextOrder }).catch((error) => notifyError(error))
  }, [patchAppConfig, proxyDisplayOrder])

  const handleToggleHideTimeout = useCallback(() => {
    setHideTimeout((prev) => !prev)
  }, [])

  const handleGroupDragStart = useCallback((event: DragStartEvent) => {
    setDraggingGroupName(String(event.active.id))
  }, [])

  const handleGroupDragCancel = useCallback(() => {
    setDraggingGroupName(null)
  }, [])

  const handleGroupDragEnd = useCallback(
    (event: DragEndEvent) => {
      setDraggingGroupName(null)
      const { active, over } = event
      if (!over || active.id === over.id) return

      const currentOrder = renderGroups.map((group) => group.name)
      const newOrder = reorderGroupOrder(
        effectiveGroupOrder,
        currentOrder,
        String(active.id),
        String(over.id)
      )
      if (!newOrder) return

      setOptimisticGroupOrder(newOrder)
      patchAppConfig({ groupOrder: newOrder }).catch((error) => {
        setOptimisticGroupOrder(null)
        notifyError(error)
      })
    },
    [effectiveGroupOrder, patchAppConfig, renderGroups]
  )

  const isSingleColumnGrid = useMemo(() => {
    if (splitContainerWidth <= 0) return false
    const leftWidth =
      isDrawerOpen && canPushDrawer
        ? splitContainerWidth - Math.max(320, splitContainerWidth / 2 - 12) - 12
        : splitContainerWidth
    return leftWidth < TWO_COLUMN_GRID_MIN_WIDTH
  }, [splitContainerWidth, isDrawerOpen, canPushDrawer])

  const groupDragModifiers = useMemo<Modifier[]>(
    () => [
      ({ transform, draggingNodeRect }) => {
        const containerRect = scrollContainerRef.current?.getBoundingClientRect() ?? null
        const singleColumn = isGridSingleColumn(
          groupGridRef.current,
          draggingNodeRect?.width,
          containerRect?.width
        )
        return constrainGroupDragTransform(transform, draggingNodeRect, containerRect, singleColumn)
      }
    ],
    []
  )

  const sortableGroupIds = useMemo(() => renderGroups.map((group) => group.name), [renderGroups])
  const draggingGroup = useMemo(
    () => (draggingGroupName ? renderGroups.find((g) => g.name === draggingGroupName) ?? null : null),
    [draggingGroupName, renderGroups]
  )
  const draggingMetrics = draggingGroup
    ? proxyGroupMetrics.get(draggingGroup.name) || { currentDelay: -1, liveCount: 0 }
    : { currentDelay: -1, liveCount: 0 }

  const effectiveChunkSize =
    !isSingleGroupMode && proxyCols !== 'auto' ? Math.min(chunkSize, 2) : chunkSize
  const effectiveIsAuto = proxyCols === 'auto'
  const listGroup = isSingleGroupMode ? detailGroup : drawerGroup

  const renderChunk = useCallback(
    (_index: number, proxies: ProxyNodeItem[]) => {
      if (!listGroup) return null
      return (
        <ProxyRowChunk
          key={`chunk-${listGroup.name}-${proxies[0]?.name}`}
          proxies={proxies}
          group={listGroup}
          isAuto={effectiveIsAuto}
          inDrawer={!isSingleGroupMode}
          chunkSize={effectiveChunkSize}
          delayVersion={delayVersion}
          delayingProxies={delayingProxies}
          mutate={mutate}
          onProxyDelay={onProxyDelay}
          onChangeProxy={onChangeProxy}
          proxyDisplayLayout={proxyDisplayLayout as 'hidden' | 'single' | 'double'}
        />
      )
    },
    [
      listGroup,
      isSingleGroupMode,
      effectiveIsAuto,
      effectiveChunkSize,
      delayVersion,
      delayingProxies,
      mutate,
      onProxyDelay,
      onChangeProxy,
      proxyDisplayLayout
    ]
  )

  const drawerMetrics = drawerGroup
    ? proxyGroupMetrics.get(drawerGroup.name) || { currentDelay: -1, liveCount: 0 }
    : { currentDelay: -1, liveCount: 0 }
  const drawerStatusDotClass = getGroupStatusDotClass(
    drawerMetrics.liveCount,
    (drawerGroup?.all || []).length
  )

  const singleGroup = isSingleGroupMode ? renderGroups[0] : null
  const singleMetrics = singleGroup
    ? proxyGroupMetrics.get(singleGroup.name) || { currentDelay: -1, liveCount: 0 }
    : { currentDelay: -1, liveCount: 0 }
  const singleStatusDotClass = getGroupStatusDotClass(
    singleMetrics.liveCount,
    (singleGroup?.all || []).length
  )

  return (
    <BasePage
      contentClassName="flex flex-col overflow-hidden"
      title={
        <div className="flex items-center gap-1.5">
          <span className="mr-0.5">{t('page.proxies.title')}</span>
          <Button
            size="sm"
            isIconOnly
            variant="light"
            className="h-6 w-6 min-w-0 app-nodrag text-foreground/75 hover:text-foreground"
            title={t('page.proxies.settings')}
            aria-label={t('page.proxies.settings')}
            onPress={() => setIsSettingModalOpen(true)}
          >
            <SlidersHorizontal className="text-[14px]" />
          </Button>
        </div>
      }
    >
      {isSettingModalOpen && <ProxySettingModal onClose={() => setIsSettingModalOpen(false)} />}
      {mode === 'direct' ? (
        <EmptyState
          icon={<Zap className="text-teal-500" />}
          title={t('page.proxies.directMode')}
          description={t('page.proxies.directModeDescription')}
        />
      ) : isLoading && (!allGroups || allGroups.length === 0) ? (
        <div className="flex-1 min-h-0 overflow-y-auto">
          <div className="grid gap-2 px-2 pt-2 pb-4 grid-cols-[repeat(auto-fill,minmax(270px,1fr))]">
            {[0, 1, 2, 3, 4, 5, 6, 7].map((slot) => (
              <ProxyCardSkeleton key={slot} />
            ))}
          </div>
        </div>
      ) : renderGroups.length === 0 ? (
        <EmptyState
          icon={<Link />}
          title={t('page.proxies.emptyTitle')}
          description={t('page.proxies.emptyDescription')}
        />
      ) : isSingleGroupMode && singleGroup ? (
        <GroupNodesPanel
          variant="single"
          group={singleGroup}
          liveCount={singleMetrics.liveCount}
          statusDotClass={singleStatusDotClass}
          searchQuery={searchQuery}
          onSearchQueryChange={setSearchQuery}
          hideTimeout={hideTimeout}
          onToggleHideTimeout={handleToggleHideTimeout}
          proxyDisplayOrder={proxyDisplayOrder as 'default' | 'delay' | 'name'}
          onCycleSortOrder={handleCycleSortOrder}
          delaying={!!delaying[singleGroup.name]}
          onTestDelay={() => void onGroupDelay(singleGroup)}
          showList
          proxyChunks={proxyChunks}
          renderChunk={renderChunk}
          virtuosoRef={virtuosoRef}
        />
      ) : (
        <div ref={splitContainerRef} className="relative flex-1 min-h-0 flex overflow-hidden">
          <div
            ref={scrollContainerRef}
            data-testid="proxies-scroll-container"
            className="flex-1 min-w-0 h-full overflow-y-auto"
            onClick={handleGridBackdropClick}
          >
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              modifiers={groupDragModifiers}
              onDragStart={handleGroupDragStart}
              onDragCancel={handleGroupDragCancel}
              onDragEnd={handleGroupDragEnd}
            >
              <SortableContext
                items={sortableGroupIds}
                strategy={isSingleColumnGrid ? verticalListSortingStrategy : rectSortingStrategy}
              >
                <div
                  ref={groupGridRef}
                  className={`grid gap-2 pt-2 pb-4 grid-cols-[repeat(auto-fill,minmax(270px,1fr))] ${
                    isDrawerOpen && canPushDrawer ? 'pl-2 pr-1' : 'px-2'
                  }`}
                >
                  {renderGroups.map((group) => {
                    const metrics = proxyGroupMetrics.get(group.name) || {
                      currentDelay: -1,
                      liveCount: 0
                    }
                    return (
                      <ProxyGroupCard
                        key={group.name}
                        group={group}
                        active={activeGroup?.name === group.name}
                        onOpen={() => handleOpenGroup(group.name)}
                        delaying={!!delaying[group.name]}
                        currentDelay={metrics.currentDelay}
                        liveCount={metrics.liveCount}
                        onGroupDelay={() => onGroupDelay(group)}
                      />
                    )
                  })}
                </div>
              </SortableContext>
              {typeof document !== 'undefined' &&
                createPortal(
                  <DragOverlay dropAnimation={GROUP_DROP_ANIMATION} zIndex={60}>
                    {draggingGroup ? (
                      <ProxyGroupCardOverlay
                        group={draggingGroup}
                        active={activeGroup?.name === draggingGroup.name}
                        onOpen={() => {}}
                        delaying={!!delaying[draggingGroup.name]}
                        currentDelay={draggingMetrics.currentDelay}
                        liveCount={draggingMetrics.liveCount}
                        onGroupDelay={async () => {}}
                      />
                    ) : null}
                  </DragOverlay>,
                  document.body
                )}
            </DndContext>
          </div>

          {drawerGroup && (
            <aside
              aria-label={drawerGroup.name}
              className={
                canPushDrawer
                  ? `rt-glass-panel flex flex-col overflow-hidden rounded-2xl border border-white/50 dark:border-white/[0.07] backdrop-blur-md bg-white/25 dark:bg-[#191D24]/88 shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_4px_20px_rgba(0,0,0,0.03)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.055),0_16px_38px_rgba(0,0,0,0.45)] ${
                      isDrawerOpen
                        ? 'shrink-0 my-2 ml-1 mr-2 w-[max(320px,calc(50%-12px))]'
                        : 'absolute top-2 right-2 bottom-2 z-30 w-[max(320px,calc(50%-12px))]'
                    } ${DRAWER_TRANSITION_BASE} ${
                      isVisualDrawerEntered
                        ? 'duration-[240ms] translate-x-0 scale-100 opacity-100'
                        : 'duration-[180ms] translate-x-7 scale-[0.985] opacity-0 pointer-events-none'
                    }`
                  : `absolute top-2 right-2 bottom-2 z-30 w-[min(460px,calc(100%-16px))] flex flex-col overflow-hidden rounded-2xl border border-white/75 dark:border-white/[0.09] bg-white/88 dark:bg-[#181C23]/94 backdrop-blur-xl shadow-[0_12px_40px_rgba(0,0,0,0.12)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.07),0_20px_48px_rgba(0,0,0,0.62)] ${DRAWER_TRANSITION_BASE} ${
                      isVisualDrawerEntered
                        ? 'duration-[240ms] translate-x-0 opacity-100'
                        : 'duration-[180ms] translate-x-full opacity-0 pointer-events-none'
                    }`
              }
            >
              <GroupNodesPanel
                variant="drawer"
                group={drawerGroup}
                liveCount={drawerMetrics.liveCount}
                statusDotClass={drawerStatusDotClass}
                searchQuery={drawerSearchQuery}
                onSearchQueryChange={setSearchQuery}
                showDrawerSearch={drawerShowSearch}
                onToggleDrawerSearch={() => {
                  setShowDrawerSearch((prev) => {
                    const next = !prev
                    if (!next) {
                      setSearchQuery('')
                    }
                    return next
                  })
                }}
                drawerSearchInputRef={drawerSearchInputRef}
                hideTimeout={hideTimeout}
                onToggleHideTimeout={handleToggleHideTimeout}
                proxyDisplayOrder={proxyDisplayOrder as 'default' | 'delay' | 'name'}
                onCycleSortOrder={handleCycleSortOrder}
                delaying={!!delaying[drawerGroup.name]}
                onTestDelay={() => void onGroupDelay(drawerGroup)}
                onClose={closeDrawer}
                showList={Boolean(drawerGroup)}
                proxyChunks={drawerChunks}
                renderChunk={renderChunk}
                virtuosoRef={virtuosoRef}
              />
            </aside>
          )}
        </div>
      )}
    </BasePage>
  )
}

export default Proxies
