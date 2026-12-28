import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import type { VirtuosoHandle } from 'react-virtuoso'
import { applyConfigChange } from '@renderer/utils/core-restart'
import { notifyError } from '@renderer/utils/notify'
import { saveFile } from '@renderer/api/file'
import { useAppConfig } from '@renderer/hooks/use-app-config'
import { useControledMihomoConfig } from '@renderer/hooks/use-controled-mihomo-config'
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
import type {
  ToolbarFilterActiveChip,
  ToolbarFilterGroup
} from '@renderer/components/base/toolbar-filter-input'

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

export function useLogsPageModel() {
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

  const [previousMaxLogDays, setPreviousMaxLogDays] = useState(maxLogDays)
  if (previousMaxLogDays !== maxLogDays) {
    setPreviousMaxLogDays(maxLogDays)
    setLogDaysInput(maxLogDays.toString())
  }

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

  const handleExportLogs = useCallback(async () => {
    if (filteredLogs.length === 0) {
      return
    }
    const content = filteredLogs
      .map((log) => `[${formatFullLogTime(log)}] [${log.type.toUpperCase()}] ${log.payload}`)
      .join('\n')
    const defaultName = `routex-logs-${new Date().toISOString().slice(0, 10)}.txt`
    await saveFile(content, defaultName, 'txt')
  }, [filteredLogs])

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

  const handleCommitLogDays = useCallback(() => {
    const val = normalizeLogDaysInput(logDaysInput)
    setLogDaysInput(val.toString())
    patchAppConfig({ maxLogDays: val }).catch((error) => notifyError(error))
  }, [logDaysInput, patchAppConfig])

  const handleLogLevelChange = useCallback(async (nextLevel: LogLevel) => {
    try {
      await applyConfigChange({ core: { 'log-level': nextLevel } })
    } catch (error) {
      notifyError(error)
    }
  }, [])

  const handleClearLogs = useCallback(() => {
    clearLogs()
    setUnreadCount(0)
  }, [clearLogs])

  const handleResetFilters = useCallback(() => {
    setModuleFilter('ALL')
    setViewLevelFilter('all')
  }, [])

  const handleAtBottomStateChange = useCallback((atBottom: boolean) => {
    setIsAtBottom(atBottom)
    if (atBottom) setUnreadCount(0)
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

  return {
    logs,
    paused,
    setPaused,
    filter,
    setFilter,
    deferredFilter,
    isRegex,
    setIsRegex,
    isInvalidRegex,
    compact,
    setCompact,
    isAtBottom,
    unreadCount,
    selectedLog,
    setSelectedLog,
    showAiDiagnostic,
    setShowAiDiagnostic,
    logDaysInput,
    setLogDaysInput,
    logLevel,
    virtuosoRef,
    filteredLogs,
    diagnosticViewLogs,
    activeChips,
    filterGroups,
    handleExportLogs,
    handleScrollToBottom,
    handleQuickFilter,
    handleCommitLogDays,
    handleLogLevelChange,
    handleClearLogs,
    handleResetFilters,
    handleAtBottomStateChange
  }
}
