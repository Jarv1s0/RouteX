import { applyConfigChange } from '@renderer/utils/core-restart'
import { notifyError } from '@renderer/utils/notify'
import BasePage from '@renderer/components/base/base-page'
import ToolbarFilterInput, {
  type ToolbarFilterActiveChip,
  type ToolbarFilterGroup
} from '@renderer/components/base/toolbar-filter-input'
import LogItem from '@renderer/components/logs/log-item'
import LogDetailModal from '@renderer/components/logs/log-detail-modal'
import { AiDiagnosticModal } from '@renderer/components/logs/ai-diagnostic-modal'
import EmptyState from '@renderer/components/base/empty-state'
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import {
  Button,
  Dropdown,
  DropdownItem,
  DropdownMenu,
  DropdownTrigger,
  Input,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Select,
  SelectItem
} from '@heroui/react'
import { Virtuoso, VirtuosoHandle } from 'react-virtuoso'
import {
  AlignJustify,
  ArrowDown,
  Download,
  FileCode2,
  Pause,
  Play,
  ScrollText,
  SlidersHorizontal,
  Trash2
} from 'lucide-react'
import { saveFile } from '@renderer/api/file'
import { useAppConfig } from '@renderer/hooks/use-app-config'
import { useControledMihomoConfig } from '@renderer/hooks/use-controled-mihomo-config'
import { CARD_STYLES } from '@renderer/utils/card-styles'
import {
  releaseLogsListeners,
  releaseLogsView,
  retainLogsListeners,
  retainLogsView,
  useLogsStore
} from '@renderer/store/use-logs-store'
import { useI18n } from '@renderer/i18n'
import { includesIgnoreCase } from '@renderer/utils/includes'
import { formatFullLogTime, parseLogPayload } from '@renderer/utils/log-styles'

function normalizeLogDaysInput(value: string): number {
  const parsed = Number.parseInt(value, 10)
  if (!Number.isFinite(parsed) || parsed < 1) {
    return 7
  }

  return Math.min(parsed, 3650)
}

const LOG_LEVEL_PRIORITY: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warning: 2,
  error: 3,
  silent: 4
}

const MODULE_FILTERS = ['ALL', 'TCP', 'DNS', 'TUN', 'RULE', 'SNIFFER'] as const
type ModuleFilter = (typeof MODULE_FILTERS)[number]
type ViewLevelFilter = 'all' | 'warnError' | 'error'

function matchesViewLevel(type: LogLevel, viewLevel: ViewLevelFilter): boolean {
  if (viewLevel === 'all') return true
  if (viewLevel === 'error') return type === 'error'
  return type === 'warning' || type === 'error'
}

type CompiledLogQuery =
  | { kind: 'empty' }
  | { kind: 'invalid-regex' }
  | { kind: 'regex'; regex: RegExp }
  | { kind: 'tokens'; includes: string[]; excludes: string[] }

function compileLogQuery(query: string, isRegex: boolean): CompiledLogQuery {
  const trimmed = query.trim()
  if (!trimmed) return { kind: 'empty' }

  if (isRegex) {
    try {
      return { kind: 'regex', regex: new RegExp(trimmed, 'i') }
    } catch {
      return { kind: 'invalid-regex' }
    }
  }

  const includes: string[] = []
  const excludes: string[] = []
  for (const token of trimmed.split(/\s+/)) {
    if (!token) continue
    if (token.startsWith('-') && token.length > 1) {
      excludes.push(token.slice(1))
    } else {
      includes.push(token)
    }
  }
  return { kind: 'tokens', includes, excludes }
}

function matchesLogQuery(log: ControllerLog, compiled: CompiledLogQuery): boolean {
  if (compiled.kind === 'empty') return true
  if (compiled.kind === 'invalid-regex') return false
  if (compiled.kind === 'regex') {
    return compiled.regex.test(log.payload) || compiled.regex.test(log.type)
  }

  for (const exclude of compiled.excludes) {
    if (includesIgnoreCase(log.payload, exclude) || includesIgnoreCase(log.type, exclude)) {
      return false
    }
  }
  for (const include of compiled.includes) {
    if (!includesIgnoreCase(log.payload, include) && !includesIgnoreCase(log.type, include)) {
      return false
    }
  }
  return true
}

const Logs: React.FC = () => {
  const { t } = useI18n()
  const logs = useLogsStore((state) => state.logs)
  const paused = useLogsStore((state) => state.paused)
  const setPaused = useLogsStore((state) => state.setPaused)
  const clearLogs = useLogsStore((state) => state.clearLogs)

  const [filter, setFilter] = useState('')
  const [isRegex, setIsRegex] = useState(false)
  const [moduleFilter, setModuleFilter] = useState<ModuleFilter>('ALL')
  const [viewLevelFilter, setViewLevelFilter] = useState<ViewLevelFilter>('all')
  const [compact, setCompact] = useState(true)
  const [isAtBottom, setIsAtBottom] = useState(true)
  const [unreadCount, setUnreadCount] = useState(0)
  const [selectedLog, setSelectedLog] = useState<(ControllerLog & { time?: string }) | null>(null)
  const [showAiDiagnostic, setShowAiDiagnostic] = useState(false)

  const { appConfig, patchAppConfig } = useAppConfig()
  const { maxLogDays = 7 } = appConfig || {}
  const [logDaysInput, setLogDaysInput] = useState(maxLogDays.toString())
  const { controledMihomoConfig } = useControledMihomoConfig()
  const { 'log-level': logLevel = 'info' } = controledMihomoConfig || {}

  const virtuosoRef = useRef<VirtuosoHandle>(null)
  const lastSeenLogIdRef = useRef<number | null>(null)
  const fallbackPrevLogKeysRef = useRef<Set<string> | null>(null)

  // Use deferred filter to prevent input lagging and reduce frequent re-filters on high volume incoming logs
  const deferredFilter = useDeferredValue(filter)

  const compiledQuery = useMemo(
    () => compileLogQuery(deferredFilter, isRegex),
    [deferredFilter, isRegex]
  )
  const isInvalidRegex = compiledQuery.kind === 'invalid-regex'

  const levelVisibleLogs = useMemo(() => {
    if (logLevel === 'silent') return []
    return logs.filter((log) => LOG_LEVEL_PRIORITY[log.type] >= LOG_LEVEL_PRIORITY[logLevel])
  }, [logs, logLevel])

  const quickFilterCounts = useMemo(() => {
    const moduleCounts: Record<ModuleFilter, number> = {
      ALL: 0,
      TCP: 0,
      DNS: 0,
      TUN: 0,
      RULE: 0,
      SNIFFER: 0
    }
    const viewLevelCounts: Record<ViewLevelFilter, number> = {
      all: 0,
      warnError: 0,
      error: 0
    }

    for (const log of levelVisibleLogs) {
      const parsedTag = parseLogPayload(log.payload).tag?.toUpperCase()
      if (matchesViewLevel(log.type, viewLevelFilter)) {
        moduleCounts.ALL += 1
        if (parsedTag && parsedTag in moduleCounts && parsedTag !== 'ALL') {
          moduleCounts[parsedTag as Exclude<ModuleFilter, 'ALL'>] += 1
        }
      }
      if (moduleFilter === 'ALL' || parsedTag === moduleFilter) {
        viewLevelCounts.all += 1
        if (matchesViewLevel(log.type, 'warnError')) viewLevelCounts.warnError += 1
        if (matchesViewLevel(log.type, 'error')) viewLevelCounts.error += 1
      }
    }

    return { moduleCounts, viewLevelCounts }
  }, [levelVisibleLogs, moduleFilter, viewLevelFilter])

  const filteredLogs = useMemo(() => {
    return levelVisibleLogs.filter((log) => {
      if (!matchesViewLevel(log.type, viewLevelFilter)) return false
      if (moduleFilter !== 'ALL') {
        const parsed = parseLogPayload(log.payload)
        if (parsed.tag?.toUpperCase() !== moduleFilter) return false
      }
      return matchesLogQuery(log, compiledQuery)
    })
  }, [levelVisibleLogs, moduleFilter, viewLevelFilter, compiledQuery])

  useEffect(() => {
    retainLogsListeners()
    retainLogsView()
    return () => {
      releaseLogsView()
      releaseLogsListeners()
    }
  }, [])

  useEffect(() => {
    setLogDaysInput(maxLogDays.toString())
  }, [maxLogDays])

  // Count newly buffered visible logs while the user is away from the bottom.
  useEffect(() => {
    const lastLog = logs.length > 0 ? logs[logs.length - 1] : undefined
    if (lastLog && typeof lastLog.id === 'number') {
      const latestId = lastLog.id
      const prevMaxId = lastSeenLogIdRef.current
      lastSeenLogIdRef.current = latestId
      fallbackPrevLogKeysRef.current = null

      if (prevMaxId === null || isAtBottom || paused) {
        if (isAtBottom) setUnreadCount(0)
        return
      }

      if (latestId <= prevMaxId) {
        return
      }

      let addedCount = 0
      for (let i = filteredLogs.length - 1; i >= 0; i--) {
        const id = filteredLogs[i].id
        if (typeof id !== 'number' || id <= prevMaxId) {
          break
        }
        addedCount += 1
      }
      if (addedCount > 0) {
        setUnreadCount((prev) => prev + addedCount)
      }
      return
    }

    lastSeenLogIdRef.current = null
    const prevKeys = fallbackPrevLogKeysRef.current
    const nextKeys = new Set<string>()
    for (let i = 0; i < logs.length; i++) {
      const log = logs[i]
      nextKeys.add(String(log.id ?? `${log.time ?? log.timestamp ?? ''}-${log.payload}`))
    }
    fallbackPrevLogKeysRef.current = nextKeys

    if (!prevKeys || isAtBottom || paused) {
      if (isAtBottom) setUnreadCount(0)
      return
    }

    let addedCount = 0
    for (let i = 0; i < filteredLogs.length; i++) {
      const log = filteredLogs[i]
      const key = String(log.id ?? `${log.time ?? log.timestamp ?? ''}-${log.payload}`)
      if (!prevKeys.has(key)) {
        addedCount += 1
      }
    }
    if (addedCount > 0) {
      setUnreadCount((prev) => prev + addedCount)
    }
  }, [logs, filteredLogs, isAtBottom, paused])

  const diagnosticViewLogs = useMemo(() => {
    if (!showAiDiagnostic || filteredLogs.length === 0) return []
    return filteredLogs
      .slice(-120)
      .map((log) => `[${formatFullLogTime(log)}] [${log.type.toUpperCase()}] ${log.payload}`)
  }, [filteredLogs, showAiDiagnostic])

  const handleExportLogs = async () => {
    if (filteredLogs.length === 0) {
      return
    }
    const content = filteredLogs
      .map((log) => `[${formatFullLogTime(log)}] [${log.type.toUpperCase()}] ${log.payload}`)
      .join('\n')
    const defaultName = `routex-logs-${new Date().toISOString().slice(0, 10)}.txt`
    await saveFile(content, defaultName, 'txt')
  }

  const handleScrollToBottom = useCallback(() => {
    if (filteredLogs.length === 0) return
    virtuosoRef.current?.scrollToIndex({
      index: filteredLogs.length - 1,
      behavior: 'smooth',
      align: 'end'
    })
    setIsAtBottom(true)
    setUnreadCount(0)
  }, [filteredLogs.length])

  const handleQuickFilter = useCallback((keyword: string) => {
    setIsRegex(false)
    setFilter(keyword)
  }, [])

  const activeChips = useMemo<ToolbarFilterActiveChip[]>(() => {
    const chips: ToolbarFilterActiveChip[] = []
    if (moduleFilter !== 'ALL') {
      chips.push({
        key: 'module',
        label: moduleFilter,
        onRemove: () => setModuleFilter('ALL')
      })
    }
    if (viewLevelFilter !== 'all') {
      chips.push({
        key: 'viewLevel',
        label:
          viewLevelFilter === 'error'
            ? t('page.logs.viewLevelError')
            : t('page.logs.viewLevelWarnError'),
        tone: viewLevelFilter === 'error' ? 'danger' : 'warning',
        onRemove: () => setViewLevelFilter('all')
      })
    }
    return chips
  }, [moduleFilter, viewLevelFilter, t])

  const filterGroups = useMemo<ToolbarFilterGroup[]>(
    () => [
      {
        key: 'module',
        title: t('page.logs.moduleGroup'),
        options: MODULE_FILTERS.map((mod) => ({
          key: mod,
          label: mod === 'ALL' ? t('page.logs.allModules') : mod,
          count: quickFilterCounts.moduleCounts[mod],
          active: moduleFilter === mod,
          onSelect: () => setModuleFilter(mod)
        }))
      },
      {
        key: 'viewLevel',
        title: t('page.logs.viewLevelGroup'),
        options: [
          {
            key: 'all',
            label: t('page.logs.viewLevelAll'),
            count: quickFilterCounts.viewLevelCounts.all,
            active: viewLevelFilter === 'all',
            onSelect: () => setViewLevelFilter('all')
          },
          {
            key: 'warnError',
            label: t('page.logs.viewLevelWarnError'),
            count: quickFilterCounts.viewLevelCounts.warnError,
            active: viewLevelFilter === 'warnError',
            tone: 'warning',
            onSelect: () => setViewLevelFilter('warnError')
          },
          {
            key: 'error',
            label: t('page.logs.viewLevelError'),
            count: quickFilterCounts.viewLevelCounts.error,
            active: viewLevelFilter === 'error',
            tone: 'danger',
            onSelect: () => setViewLevelFilter('error')
          }
        ]
      }
    ],
    [moduleFilter, quickFilterCounts, t, viewLevelFilter]
  )

  return (
    <BasePage
      contentClassName="flex flex-col overflow-hidden"
      title={
        <div className="flex items-center gap-2">
          <span>{t('page.logs.title')}</span>
          <Popover
            placement="bottom-start"
            offset={8}
            classNames={{ content: `${CARD_STYLES.GLASS_POPOVER} p-3 w-56` }}
          >
            <PopoverTrigger>
              <Button
                size="sm"
                isIconOnly
                variant="light"
                aria-label={t('page.logs.settings')}
                title={t('page.logs.settings')}
                className="h-6 w-6 min-w-0 app-nodrag text-foreground/75 hover:text-foreground"
              >
                <SlidersHorizontal className="text-[14px]" />
              </Button>
            </PopoverTrigger>
            <PopoverContent>
              <div className="w-full flex flex-col gap-2">
                <span className="text-xs font-semibold text-foreground/85">
                  {t('page.logs.settings')}
                </span>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-foreground/75">{t('page.logs.retentionDays')}</span>
                  <div className="flex items-center gap-1">
                    <Input
                      size="sm"
                      type="number"
                      className="w-[54px]"
                      classNames={{
                        ...CARD_STYLES.GLASS_INPUT,
                        input: `${CARD_STYLES.GLASS_INPUT.input} text-center`
                      }}
                      aria-label={t('page.logs.retentionDays')}
                      min={1}
                      value={logDaysInput}
                      onValueChange={setLogDaysInput}
                      onBlur={() => {
                        const val = normalizeLogDaysInput(logDaysInput)
                        setLogDaysInput(val.toString())
                        patchAppConfig({ maxLogDays: val }).catch((error) => notifyError(error))
                      }}
                    />
                    <span className="text-xs text-foreground/65">{t('page.logs.days')}</span>
                  </div>
                </div>
                <span className="text-[11px] text-foreground/55">{t('page.logs.retentionHint')}</span>
              </div>
            </PopoverContent>
          </Popover>
        </div>
      }
    >
      {selectedLog && <LogDetailModal log={selectedLog} onClose={() => setSelectedLog(null)} />}
      {showAiDiagnostic && (
        <AiDiagnosticModal
          viewLogs={diagnosticViewLogs}
          onClose={() => setShowAiDiagnostic(false)}
        />
      )}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
        <div className="shrink-0 z-40 bg-transparent w-full overflow-x-auto px-2 py-2">
          <div className={`w-full flex items-center gap-2 ${CARD_STYLES.GLASS_TOOLBAR}`}>
            {/* Left: Core Log Level */}
            <Select
              classNames={CARD_STYLES.GLASS_SELECT}
              popoverProps={{
                classNames: { content: 'min-w-[100px]' }
              }}
              listboxProps={{
                itemClasses: {
                  base: 'gap-2 px-2 rounded-lg data-[hover=true]:bg-default-100/50 dark:data-[hover=true]:bg-white/[0.08]',
                  selectedIcon: 'w-3 h-3'
                }
              }}
              className="w-[75px] shrink-0"
              size="sm"
              aria-label={t('page.logs.level')}
              selectedKeys={new Set([logLevel])}
              disallowEmptySelection={true}
              onSelectionChange={async (v) => {
                try {
                  await applyConfigChange({ core: { 'log-level': v.currentKey as LogLevel } })
                } catch (error) {
                  notifyError(error)
                }
              }}
            >
              <SelectItem key="silent">{t('page.logs.silent')}</SelectItem>
              <SelectItem key="error">{t('page.logs.error')}</SelectItem>
              <SelectItem key="warning">{t('page.logs.warning')}</SelectItem>
              <SelectItem key="info">{t('page.logs.info')}</SelectItem>
              <SelectItem key="debug">{t('page.logs.debug')}</SelectItem>
            </Select>

            {/* Center: Unified Filter Input */}
            <ToolbarFilterInput
              value={filter}
              onValueChange={setFilter}
              placeholder={t('common.search')}
              title={t('page.logs.searchHint')}
              isInvalid={isInvalidRegex}
              startIcon={<ScrollText className="text-foreground/60 text-sm shrink-0" />}
              countLabel={`${filteredLogs.length} / ${logs.length}`}
              activeChips={activeChips}
              filterGroups={filterGroups}
              onResetFilters={() => {
                setModuleFilter('ALL')
                setViewLevelFilter('all')
              }}
              extraEndContent={
                <div className="flex items-center gap-1 shrink-0">
                  {paused && (
                    <span className="px-1.5 py-0.5 rounded-full bg-warning/15 text-warning text-[10px] font-medium whitespace-nowrap">
                      {t('page.logs.pausedBadge')}
                    </span>
                  )}
                  <Button
                    size="sm"
                    variant={isRegex ? 'solid' : 'flat'}
                    title={t('page.logs.regexSearch')}
                    aria-label={t('page.logs.regexSearch')}
                    aria-pressed={isRegex}
                    className={`min-w-7 h-6 px-2 rounded-full text-xs font-mono font-semibold transition-all ${
                      isRegex
                        ? 'bg-primary text-primary-foreground border border-primary shadow-sm'
                        : 'bg-default-200/75 dark:bg-white/[0.055] text-foreground/80 border border-default-300/60 dark:border-white/[0.08] hover:bg-default-300/80 dark:hover:bg-white/[0.1] hover:text-foreground'
                    }`}
                    onPress={() => setIsRegex((prev) => !prev)}
                  >
                    .*
                  </Button>
                </div>
              }
            />

            {/* Right: Actions Group */}
            <div className="flex items-center gap-1 shrink-0">
              <Button
                size="sm"
                isIconOnly
                title={t('page.logs.compactMode')}
                aria-label={t('page.logs.compactMode')}
                aria-pressed={compact}
                className={
                  compact
                    ? `bg-primary/[0.11] text-primary hover:bg-primary/[0.17] dark:bg-primary/[0.18] dark:text-primary-600 dark:hover:bg-primary/[0.24] ${CARD_STYLES.GLASS_TOOLBAR_BUTTON}`
                    : CARD_STYLES.TOOLBAR_ICON_BUTTON
                }
                variant="light"
                onPress={() => setCompact((prev) => !prev)}
              >
                <AlignJustify className="text-[14px]" />
              </Button>

              <Button
                size="sm"
                isIconOnly
                aria-label={paused ? t('page.logs.resume') : t('page.logs.pause')}
                title={paused ? t('page.logs.resume') : t('page.logs.pause')}
                className={
                  paused
                    ? `bg-warning/15 text-warning hover:bg-warning/20 dark:bg-warning/20 dark:hover:bg-warning/25 ${CARD_STYLES.GLASS_TOOLBAR_BUTTON}`
                    : CARD_STYLES.TOOLBAR_ICON_BUTTON
                }
                variant="light"
                onPress={() => {
                  setPaused(!paused)
                }}
              >
                {paused ? <Play className="text-[14px]" /> : <Pause className="text-[14px]" />}
              </Button>

              <Button
                size="sm"
                isIconOnly
                aria-label={t('page.logs.clear')}
                title={t('page.logs.clear')}
                className={`text-foreground/80 hover:text-danger hover:bg-danger/10 ${CARD_STYLES.GLASS_TOOLBAR_BUTTON}`}
                variant="light"
                onPress={() => {
                  clearLogs()
                  setUnreadCount(0)
                }}
              >
                <Trash2 className="text-[14px]" />
              </Button>

              <Dropdown placement="bottom-end" classNames={CARD_STYLES.GLASS_DROPDOWN}>
                <DropdownTrigger>
                  <Button
                    size="sm"
                    isIconOnly
                    aria-label={t('page.logs.export')}
                    title={t('page.logs.export')}
                    className={`text-foreground/80 hover:text-primary hover:bg-primary/10 ${CARD_STYLES.GLASS_TOOLBAR_BUTTON}`}
                    variant="light"
                  >
                    <Download className="text-[14px]" />
                  </Button>
                </DropdownTrigger>
                <DropdownMenu
                  aria-label={t('page.logs.export')}
                  disabledKeys={filteredLogs.length === 0 ? ['export-logs'] : []}
                  onAction={(key) => {
                    if (key === 'export-logs') {
                      void handleExportLogs()
                    } else if (key === 'ai-diagnostic') {
                      setShowAiDiagnostic(true)
                    }
                  }}
                >
                  <DropdownItem key="export-logs" startContent={<Download className="h-4 w-4" />}>
                    {t('page.logs.exportRaw')}
                  </DropdownItem>
                  <DropdownItem
                    key="ai-diagnostic"
                    startContent={<FileCode2 className="h-4 w-4" />}
                  >
                    {t('page.logs.exportAiDiagnostic')}
                  </DropdownItem>
                </DropdownMenu>
              </Dropdown>
            </div>
          </div>
        </div>

        <div className="flex-1 min-h-0 relative">
          {filteredLogs.length === 0 ? (
            <EmptyState
              icon={<ScrollText />}
              title={t('page.logs.emptyTitle')}
              description={t('page.logs.emptyDescription')}
            />
          ) : (
            <Virtuoso
              ref={virtuosoRef}
              data={filteredLogs}
              initialTopMostItemIndex={filteredLogs.length - 1}
              followOutput={!paused && isAtBottom ? 'smooth' : false}
              atBottomStateChange={(atBottom) => {
                setIsAtBottom(atBottom)
                if (atBottom) setUnreadCount(0)
              }}
              itemContent={(i, log) => {
                return (
                  <LogItem
                    index={i}
                    id={log.id}
                    key={log.id ?? `${log.time ?? log.timestamp ?? ''}-${log.payload}-${i}`}
                    time={log.time}
                    timestamp={log.timestamp}
                    shortTime={log.shortTime}
                    type={log.type}
                    payload={log.payload}
                    compact={compact}
                    searchQuery={deferredFilter}
                    isRegexSearch={isRegex}
                    onPress={setSelectedLog}
                    onQuickFilter={handleQuickFilter}
                  />
                )
              }}
            />
          )}

          {!isAtBottom && filteredLogs.length > 0 && (
            <div className="absolute bottom-4 right-4 z-30">
              <Button
                size="sm"
                color="primary"
                variant="shadow"
                startContent={<ArrowDown className="text-sm" />}
                className="h-8 px-3 rounded-full text-xs font-medium"
                onPress={handleScrollToBottom}
              >
                {unreadCount > 0
                  ? `${t('page.logs.newLogsCount', { count: unreadCount })} · ${t('page.logs.scrollToBottom')}`
                  : t('page.logs.scrollToBottom')}
              </Button>
            </div>
          )}
        </div>
      </div>
    </BasePage>
  )
}

export default Logs
