import { useMemo } from 'react'
import {
  Button,
  Dropdown,
  DropdownItem,
  DropdownMenu,
  DropdownSection,
  DropdownTrigger,
  Tab,
  Tabs
} from '@heroui/react'
import { CARD_STYLES } from '@renderer/utils/card-styles'
import ToolbarFilterInput, {
  type ToolbarFilterActiveChip,
  type ToolbarFilterGroup
} from '@renderer/components/base/toolbar-filter-input'
import type { ConnectionQuickFilterCounts } from '@renderer/hooks/use-connection-derived'
import {
  DEFAULT_CONNECTION_QUICK_FILTER,
  type ConnectionNetworkFilter,
  type ConnectionOrderBy,
  type ConnectionQuickFilter,
  type ConnectionRouteFilter,
  type ConnectionTab,
  type ConnectionViewMode
} from '@renderer/components/connections/shared'
import {
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  Check,
  Eye,
  EyeOff,
  LayoutGrid,
  List,
  Pause,
  Play,
  Trash2,
  X
} from 'lucide-react'
import { useI18n, type TranslationKey } from '@renderer/i18n'

interface ConnectionsToolbarProps {
  activeCount: number
  closedCount: number
  filteredCount: number
  totalCount: number
  tab: ConnectionTab
  viewMode: ConnectionViewMode
  filter: string
  quickFilter: ConnectionQuickFilter
  quickFilterCounts: ConnectionQuickFilterCounts
  connectionOrderBy: ConnectionOrderBy
  connectionDirection: 'asc' | 'desc'
  isPaused: boolean
  showHidden: boolean
  hiddenRulesCount: number
  setFilter: React.Dispatch<React.SetStateAction<string>>
  setQuickFilter: React.Dispatch<React.SetStateAction<ConnectionQuickFilter>>
  setViewMode: React.Dispatch<React.SetStateAction<ConnectionViewMode>>
  setPaused: (paused: boolean) => void
  setShowHidden: React.Dispatch<React.SetStateAction<boolean>>
  onTabChange: (tab: ConnectionTab) => void
  onOrderByChange: (orderBy: ConnectionOrderBy) => Promise<void>
  onDirectionToggle: () => Promise<void>
  onBulkAction: () => void
  onClearAllHidden: () => void
}

const ROUTE_FILTER_OPTIONS: Array<{
  key: ConnectionRouteFilter
  labelKey: TranslationKey
}> = [
  { key: 'all', labelKey: 'connections.quickFilter.all' },
  { key: 'proxy', labelKey: 'connections.quickFilter.proxy' },
  { key: 'direct', labelKey: 'connections.quickFilter.direct' }
]

const NETWORK_FILTER_OPTIONS: Array<{
  key: ConnectionNetworkFilter
  labelKey?: TranslationKey
  rawLabel?: string
}> = [
  { key: 'all', labelKey: 'connections.quickFilter.allNetworks' },
  { key: 'tcp', rawLabel: 'TCP' },
  { key: 'udp', rawLabel: 'UDP' }
]

const VIEW_MODE_ICONS: Record<ConnectionViewMode, React.ReactNode> = {
  table: <LayoutGrid className="text-[14px]" />,
  list: <List className="text-[14px]" />
}

const COUNT_BADGE_CLASS = 'text-[11px] font-medium leading-none tabular-nums text-current'

// 排序菜单合并了字段与方向共十项，适当放宽高度上限以在常规与最小窗口下一次展示
const SORT_DROPDOWN_CLASS_NAMES = {
  ...CARD_STYLES.GLASS_DROPDOWN,
  content: `${CARD_STYLES.GLASS_DROPDOWN.content} max-h-[min(460px,calc(100vh-128px))]`
}

const ORDER_OPTIONS: {
  key: ConnectionOrderBy
  labelKey: TranslationKey
}[] = [
  { key: 'upload', labelKey: 'connections.order.upload' },
  { key: 'download', labelKey: 'connections.order.download' },
  { key: 'uploadSpeed', labelKey: 'connections.order.uploadSpeed' },
  { key: 'downloadSpeed', labelKey: 'connections.order.downloadSpeed' },
  { key: 'time', labelKey: 'connections.order.time' },
  { key: 'process', labelKey: 'connections.order.process' },
  { key: 'type', labelKey: 'connections.order.type' },
  { key: 'rule', labelKey: 'connections.order.rule' }
]

export default function ConnectionsToolbar({
  activeCount,
  closedCount,
  filteredCount,
  totalCount,
  tab,
  viewMode,
  filter,
  quickFilter,
  quickFilterCounts,
  connectionOrderBy,
  connectionDirection,
  isPaused,
  showHidden,
  hiddenRulesCount,
  setFilter,
  setQuickFilter,
  setViewMode,
  setPaused,
  setShowHidden,
  onTabChange,
  onOrderByChange,
  onDirectionToggle,
  onBulkAction,
  onClearAllHidden
}: ConnectionsToolbarProps): React.ReactNode {
  const { t } = useI18n()

  const activeChips = useMemo<ToolbarFilterActiveChip[]>(() => {
    const chips: ToolbarFilterActiveChip[] = []
    if (quickFilter.route !== 'all') {
      chips.push({
        key: 'route',
        label: t(`connections.quickFilter.${quickFilter.route}`),
        onRemove: () => setQuickFilter((prev) => ({ ...prev, route: 'all' }))
      })
    }
    if (quickFilter.network !== 'all') {
      chips.push({
        key: 'network',
        label: quickFilter.network.toUpperCase(),
        onRemove: () => setQuickFilter((prev) => ({ ...prev, network: 'all' }))
      })
    }
    return chips
  }, [quickFilter.network, quickFilter.route, setQuickFilter, t])

  const filterGroups = useMemo<ToolbarFilterGroup[]>(
    () => [
      {
        key: 'route',
        title: t('connections.quickFilter.routeGroup'),
        options: ROUTE_FILTER_OPTIONS.map((option) => ({
          key: option.key,
          label: t(option.labelKey),
          count: quickFilterCounts.route[option.key],
          active: quickFilter.route === option.key,
          onSelect: () => setQuickFilter((prev) => ({ ...prev, route: option.key }))
        }))
      },
      {
        key: 'network',
        title: t('connections.quickFilter.networkGroup'),
        options: NETWORK_FILTER_OPTIONS.map((option) => ({
          key: option.key,
          label: option.labelKey ? t(option.labelKey) : option.rawLabel!,
          count: quickFilterCounts.network[option.key],
          active: quickFilter.network === option.key,
          onSelect: () => setQuickFilter((prev) => ({ ...prev, network: option.key }))
        }))
      }
    ],
    [quickFilter.network, quickFilter.route, quickFilterCounts, setQuickFilter, t]
  )

  const currentOrderLabel =
    t(ORDER_OPTIONS.find((item) => item.key === connectionOrderBy)?.labelKey ?? 'connections.order.time')

  return (
    <div className="shrink-0 z-40 w-full overflow-x-auto px-2.5 py-2">
      <div className={`flex items-center w-full gap-1.5 ${CARD_STYLES.GLASS_TOOLBAR}`}>
        <Tabs
          size="md"
          variant="solid"
          radius="lg"
          selectedKey={tab}
          onSelectionChange={(key) => onTabChange(key as ConnectionTab)}
          classNames={CARD_STYLES.GLASS_TABS}
        >
          <Tab
            key="active"
            title={
              <div className="flex items-center gap-1.5">
                <span>{t('connections.active')}</span>
                <span className={COUNT_BADGE_CLASS}>{activeCount}</span>
              </div>
            }
          />
          <Tab
            key="closed"
            title={
              <div className="flex items-center gap-1.5">
                <span>{t('connections.closed')}</span>
                {closedCount > 0 && <span className={COUNT_BADGE_CLASS}>{closedCount}</span>}
              </div>
            }
          />
        </Tabs>

        <ToolbarFilterInput
          value={filter}
          onValueChange={setFilter}
          placeholder={t('common.filter')}
          countLabel={`${filteredCount} / ${totalCount}`}
          activeChips={activeChips}
          filterGroups={filterGroups}
          onResetFilters={() => setQuickFilter(DEFAULT_CONNECTION_QUICK_FILTER)}
          extraEndContent={
            isPaused ? (
              <span className="px-1.5 py-0.5 rounded-full bg-warning/15 text-warning text-[10px] font-medium whitespace-nowrap">
                {t('page.logs.pausedBadge')}
              </span>
            ) : null
          }
        />

        {/* 合并排序字段与升降序为紧凑单下拉触发器，保证窄窗单行空间 */}
        <Dropdown classNames={SORT_DROPDOWN_CLASS_NAMES}>
          <DropdownTrigger>
            <Button
              size="sm"
              isIconOnly
              variant="light"
              aria-label={`${t('connections.sort')}: ${currentOrderLabel}`}
              title={`${t('connections.sort')}: ${currentOrderLabel} (${
                connectionDirection === 'asc'
                  ? t('connections.sortAsc')
                  : t('connections.sortDesc')
              })`}
              className={CARD_STYLES.TOOLBAR_ICON_BUTTON}
            >
              {connectionDirection === 'asc' ? (
                <ArrowUpNarrowWide className="text-[14px]" />
              ) : (
                <ArrowDownWideNarrow className="text-[14px]" />
              )}
            </Button>
          </DropdownTrigger>
          <DropdownMenu
            variant="flat"
            classNames={CARD_STYLES.GLASS_DROPDOWN_MENU}
            itemClasses={CARD_STYLES.GLASS_DROPDOWN_ITEM}
            aria-label={t('connections.sort')}
            onAction={(key) => {
              const actionKey = String(key)
              if (actionKey === 'dir:asc' && connectionDirection !== 'asc') {
                void onDirectionToggle()
              } else if (actionKey === 'dir:desc' && connectionDirection !== 'desc') {
                void onDirectionToggle()
              } else if (actionKey.startsWith('order:')) {
                const orderBy = actionKey.slice(6) as ConnectionOrderBy
                if (orderBy !== connectionOrderBy) {
                  void onOrderByChange(orderBy)
                }
              }
            }}
          >
            <DropdownSection title={t('connections.sort')} showDivider>
              {ORDER_OPTIONS.map((option) => (
                <DropdownItem
                  key={`order:${option.key}`}
                  endContent={
                    connectionOrderBy === option.key ? (
                      <Check className="text-primary text-sm" />
                    ) : null
                  }
                >
                  {t(option.labelKey)}
                </DropdownItem>
              ))}
            </DropdownSection>
            <DropdownSection title={t('connections.sortDirection')}>
              <DropdownItem
                key="dir:asc"
                startContent={<ArrowUpNarrowWide className="text-base" />}
                endContent={
                  connectionDirection === 'asc' ? (
                    <Check className="text-primary text-sm" />
                  ) : null
                }
              >
                {t('connections.sortAsc')}
              </DropdownItem>
              <DropdownItem
                key="dir:desc"
                startContent={<ArrowDownWideNarrow className="text-base" />}
                endContent={
                  connectionDirection === 'desc' ? (
                    <Check className="text-primary text-sm" />
                  ) : null
                }
              >
                {t('connections.sortDesc')}
              </DropdownItem>
            </DropdownSection>
          </DropdownMenu>
        </Dropdown>

        <Dropdown classNames={CARD_STYLES.GLASS_DROPDOWN}>
          <DropdownTrigger>
            <Button
              size="sm"
              isIconOnly
              variant="light"
              aria-label={t('connections.viewSwitch')}
              title={t('connections.viewSwitch')}
              className={CARD_STYLES.TOOLBAR_ICON_BUTTON}
            >
              {VIEW_MODE_ICONS[viewMode]}
            </Button>
          </DropdownTrigger>
          <DropdownMenu
            variant="flat"
            classNames={CARD_STYLES.GLASS_DROPDOWN_MENU}
            itemClasses={CARD_STYLES.GLASS_DROPDOWN_ITEM}
            aria-label={t('connections.viewSwitch')}
            selectionMode="single"
            selectedKeys={new Set([viewMode])}
            onSelectionChange={(keys) => {
              const nextViewMode = Array.from(keys)[0] as ConnectionViewMode | undefined
              if (nextViewMode) {
                setViewMode(nextViewMode)
              }
            }}
          >
            <DropdownItem key="list" startContent={<List />}>
              {t('connections.cardView')}
            </DropdownItem>
            <DropdownItem key="table" startContent={<LayoutGrid />}>
              {t('connections.tableView')}
            </DropdownItem>
          </DropdownMenu>
        </Dropdown>

        <Button
          size="sm"
          isIconOnly
          variant="light"
          className={
            isPaused
              ? `bg-warning/15 text-warning hover:bg-warning/20 dark:bg-warning/20 dark:hover:bg-warning/25 ${CARD_STYLES.GLASS_TOOLBAR_BUTTON}`
              : CARD_STYLES.TOOLBAR_ICON_BUTTON
          }
          aria-label={isPaused ? t('connections.resume') : t('connections.pause')}
          title={isPaused ? t('connections.resume') : t('connections.pause')}
          onPress={() => setPaused(!isPaused)}
        >
          {isPaused ? <Play className="text-[14px]" /> : <Pause className="text-[14px]" />}
        </Button>

        <Button
          size="sm"
          isIconOnly
          variant="light"
          className={`text-foreground/80 hover:text-danger hover:bg-danger/10 ${CARD_STYLES.GLASS_TOOLBAR_BUTTON}`}
          aria-label={tab === 'active' ? t('connections.closeAll') : t('connections.clearRecords')}
          title={tab === 'active' ? t('connections.closeAll') : t('connections.clearRecords')}
          onPress={onBulkAction}
        >
          {tab === 'active' ? <X className="text-[14px]" /> : <Trash2 className="text-[14px]" />}
        </Button>

        {hiddenRulesCount > 0 && (
          <>
            <Button
              size="sm"
              isIconOnly
              variant={showHidden ? 'flat' : 'light'}
              color={showHidden ? 'primary' : 'default'}
              className={
                showHidden
                  ? CARD_STYLES.GLASS_TOOLBAR_BUTTON
                  : `text-foreground/75 hover:text-primary hover:bg-primary/10 ${CARD_STYLES.GLASS_TOOLBAR_BUTTON}`
              }
              aria-label={
                showHidden
                  ? t('connections.hideFiltered', { count: hiddenRulesCount })
                  : t('connections.showHidden', { count: hiddenRulesCount })
              }
              title={
                showHidden
                  ? t('connections.hideFiltered', { count: hiddenRulesCount })
                  : t('connections.showHidden', { count: hiddenRulesCount })
              }
              onPress={() => setShowHidden(!showHidden)}
            >
              {showHidden ? <Eye className="text-[14px]" /> : <EyeOff className="text-[14px]" />}
            </Button>
            <Button
              size="sm"
              isIconOnly
              variant="light"
              className={`text-foreground/75 hover:text-warning hover:bg-warning/10 ${CARD_STYLES.GLASS_TOOLBAR_BUTTON}`}
              aria-label={t('connections.clearHidden')}
              title={t('connections.clearHidden')}
              onPress={onClearAllHidden}
            >
              <Trash2 className="text-[14px]" />
            </Button>
          </>
        )}
      </div>
    </div>
  )
}
