import { Button, Input, Spinner } from '@heroui/react'
import EmptyState from '@renderer/components/base/empty-state'
import FlaggedName from '@renderer/components/base/flagged-name'
import SecondaryModalCloseButton from '@renderer/components/base/secondary-modal-close'
import { GroupIconBadge } from '@renderer/components/proxies/proxy-group-card'
import { useI18n } from '@renderer/i18n'
import { ProxyNodeItem } from '@renderer/hooks/use-proxy-list-model'
import { CARD_STYLES } from '@renderer/utils/card-styles'
import { normalizeNodeName } from '@renderer/utils/flags'
import {
  ArrowDownAZ,
  ArrowDownNarrowWide,
  ArrowUpDown,
  EyeOff,
  Gauge,
  Search
} from 'lucide-react'
import React from 'react'
import { Virtuoso, VirtuosoHandle } from 'react-virtuoso'

const VirtuosoFooter: React.FC = () => <div className="h-3" />
const VIRTUOSO_COMPONENTS = { Footer: VirtuosoFooter }

interface GroupDetailSummaryProps {
  group: ControllerMixedGroup
  liveCount: number
  statusDotClass: string
}

const GroupDetailSummary: React.FC<GroupDetailSummaryProps> = ({
  group,
  liveCount,
  statusDotClass
}) => {
  const groupDisplayName = normalizeNodeName(group.name)

  return (
    <div className="flex items-center gap-2.5 min-w-0 flex-1">
      <GroupIconBadge
        icon={group.icon}
        fallbackFlag={groupDisplayName.flag}
        active
        size="lg"
      />
      <div className="flex flex-col min-w-0">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="truncate font-bold text-[15px] leading-tight text-foreground"
            title={group.name}
          >
            {groupDisplayName.label || group.name}
          </span>
          <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wider text-foreground/65">
            {group.type}
          </span>
        </div>
        <div className="mt-0.5 flex items-center gap-2 min-w-0 text-xs text-foreground/75">
          <span className="flex items-center gap-1.5 shrink-0 font-mono tabular-nums">
            <span className={`w-1.5 h-1.5 rounded-full ${statusDotClass}`} />
            {liveCount}
            <span className="opacity-45">/</span>
            {(group.all || []).length}
          </span>
          {group.now && (
            <>
              <span className="text-foreground/40">·</span>
              <FlaggedName
                name={group.now}
                className="text-foreground/85"
                title={group.now}
              />
            </>
          )}
        </div>
      </div>
    </div>
  )
}

interface GroupNodesPanelProps {
  variant: 'single' | 'drawer'
  group: ControllerMixedGroup
  liveCount: number
  statusDotClass: string
  searchQuery: string
  onSearchQueryChange: (value: string) => void
  showDrawerSearch?: boolean
  onToggleDrawerSearch?: () => void
  drawerSearchInputRef?: React.RefObject<HTMLInputElement | null>
  hideTimeout?: boolean
  onToggleHideTimeout?: () => void
  proxyDisplayOrder?: 'default' | 'delay' | 'name'
  onCycleSortOrder?: () => void
  delaying: boolean
  onTestDelay: () => void
  onClose?: () => void
  showList: boolean
  proxyChunks: ProxyNodeItem[][]
  renderChunk: (index: number, proxies: ProxyNodeItem[]) => React.ReactNode
  virtuosoRef: React.RefObject<VirtuosoHandle | null>
}

/**
 * 代理组节点详情面板，统一单分组整页视图与右侧抽屉视图的头部、搜索、测速与虚拟列表。
 */
const GroupNodesPanel: React.FC<GroupNodesPanelProps> = ({
  variant,
  group,
  liveCount,
  statusDotClass,
  searchQuery,
  onSearchQueryChange,
  showDrawerSearch = false,
  onToggleDrawerSearch,
  drawerSearchInputRef,
  hideTimeout = false,
  onToggleHideTimeout,
  proxyDisplayOrder = 'default',
  onCycleSortOrder,
  delaying,
  onTestDelay,
  onClose,
  showList,
  proxyChunks,
  renderChunk,
  virtuosoRef
}) => {
  const { t } = useI18n()

  const inactiveIconButtonClass =
    'h-8 w-8 min-w-8 rounded-full bg-default-100/70 dark:bg-white/[0.055] text-foreground/75 shadow-sm transition-all duration-150 hover:bg-default-200/70 dark:hover:bg-white/[0.09] hover:text-foreground'
  const activeIconButtonClass =
    'h-8 w-8 min-w-8 rounded-full bg-primary/10 hover:bg-primary/20 text-primary shadow-sm'

  const sortModeLabel =
    proxyDisplayOrder === 'delay'
      ? t('proxies.sort.delay')
      : proxyDisplayOrder === 'name'
        ? t('proxies.sort.name')
        : t('proxies.sort.default')
  const quickSortTitle = t('proxies.quickSortTitle', { mode: sortModeLabel })
  const hideTimeoutTitle = hideTimeout ? t('proxies.showTimeout') : t('proxies.hideTimeout')

  const quickSortButton = onCycleSortOrder ? (
    <Button
      variant={proxyDisplayOrder !== 'default' ? 'flat' : 'light'}
      color={proxyDisplayOrder !== 'default' ? 'primary' : 'default'}
      size="sm"
      isIconOnly
      radius="full"
      aria-label={quickSortTitle}
      title={quickSortTitle}
      className={proxyDisplayOrder !== 'default' ? activeIconButtonClass : inactiveIconButtonClass}
      onPress={onCycleSortOrder}
    >
      {proxyDisplayOrder === 'delay' ? (
        <ArrowDownNarrowWide className="text-[14px]" />
      ) : proxyDisplayOrder === 'name' ? (
        <ArrowDownAZ className="text-[14px]" />
      ) : (
        <ArrowUpDown className="text-[14px]" />
      )}
    </Button>
  ) : null

  const hideTimeoutButton = onToggleHideTimeout ? (
    <Button
      variant={hideTimeout ? 'flat' : 'light'}
      color={hideTimeout ? 'primary' : 'default'}
      size="sm"
      isIconOnly
      radius="full"
      aria-label={hideTimeoutTitle}
      title={hideTimeoutTitle}
      aria-pressed={hideTimeout}
      className={hideTimeout ? activeIconButtonClass : inactiveIconButtonClass}
      onPress={onToggleHideTimeout}
    >
      <EyeOff className="text-[14px]" />
    </Button>
  ) : null

  const searchInput = (ref?: React.RefObject<HTMLInputElement | null>, className?: string) => (
    <Input
      ref={ref}
      variant="flat"
      size="sm"
      value={searchQuery}
      placeholder={t('page.proxies.searchNodes')}
      aria-label={t('page.proxies.searchNodes')}
      isClearable
      onValueChange={onSearchQueryChange}
      startContent={<Search className="text-foreground/60 text-sm shrink-0" />}
      className={className}
      classNames={CARD_STYLES.GLASS_INPUT}
    />
  )

  const delayButton = (
    <Button
      variant="flat"
      color="primary"
      size="sm"
      isIconOnly
      radius="full"
      aria-label={t('proxies.testGroup')}
      title={t('proxies.testGroup')}
      className="h-8 w-8 min-w-8 rounded-full bg-primary/10 hover:bg-primary/20 text-primary shadow-sm"
      onPress={onTestDelay}
      isDisabled={delaying}
    >
      {delaying ? <Spinner size="sm" color="primary" /> : <Gauge className="text-[14px]" />}
    </Button>
  )

  return (
    <div
      className={
        variant === 'single'
          ? 'flex-1 min-h-0 flex flex-col overflow-hidden'
          : 'h-full w-full min-w-[320px] flex flex-col overflow-hidden'
      }
    >
      {variant === 'single' ? (
        <div className="shrink-0 px-2 pt-2">
          <div
            className={`w-full flex flex-wrap items-center justify-between gap-2 ${CARD_STYLES.GLASS_TOOLBAR}`}
          >
            <GroupDetailSummary
              group={group}
              liveCount={liveCount}
              statusDotClass={statusDotClass}
            />
            <div className="flex items-center gap-1.5 shrink-0">
              {searchInput(undefined, 'w-[150px] sm:w-[190px]')}
              {quickSortButton}
              {hideTimeoutButton}
              {delayButton}
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className="shrink-0 px-4 py-3 border-b border-default-200/50 dark:border-white/[0.06] flex items-center justify-between gap-2">
            {onClose ? (
              <button
                type="button"
                onClick={onClose}
                aria-label={`${t('common.close')} ${group.name}`}
                title={`${t('common.close')} ${group.name}`}
                className="flex flex-1 min-w-0 items-center text-left cursor-pointer appearance-none border-0 bg-transparent p-0"
              >
                <GroupDetailSummary
                  group={group}
                  liveCount={liveCount}
                  statusDotClass={statusDotClass}
                />
              </button>
            ) : (
              <GroupDetailSummary
                group={group}
                liveCount={liveCount}
                statusDotClass={statusDotClass}
              />
            )}
            <div className="flex items-center gap-1.5 shrink-0">
              <Button
                variant={showDrawerSearch || searchQuery ? 'flat' : 'light'}
                color={showDrawerSearch || searchQuery ? 'primary' : 'default'}
                size="sm"
                isIconOnly
                radius="full"
                aria-label={t('page.proxies.searchNodes')}
                title={t('page.proxies.searchNodes')}
                aria-expanded={showDrawerSearch}
                className={
                  showDrawerSearch || searchQuery ? activeIconButtonClass : inactiveIconButtonClass
                }
                onPress={onToggleDrawerSearch}
              >
                <Search className="text-[14px]" />
              </Button>
              {quickSortButton}
              {hideTimeoutButton}
              {delayButton}
              {onClose && <SecondaryModalCloseButton onPress={onClose} />}
            </div>
          </div>
          {showDrawerSearch && (
            <div className="shrink-0 px-2 pt-2 pb-0.5 animate-fade-in">
              {searchInput(drawerSearchInputRef)}
            </div>
          )}
        </>
      )}

      <div className="flex-1 min-h-0">
        {showList ? (
          proxyChunks.length === 0 ? (
            <EmptyState
              icon={<Search />}
              title={t('page.proxies.noMatchingNodes')}
              description={t('page.proxies.noMatchingNodesDescription')}
            />
          ) : (
            <Virtuoso
              ref={virtuosoRef}
              data={proxyChunks}
              itemContent={renderChunk}
              components={VIRTUOSO_COMPONENTS}
            />
          )
        ) : null}
      </div>
    </div>
  )
}

export default GroupNodesPanel
