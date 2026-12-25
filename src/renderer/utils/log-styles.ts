const LOG_TYPE_STYLES: Record<
  string,
  {
    marker: string
    listBadge: string
    detailBadge: string
  }
> = {
  error: {
    marker: 'bg-danger',
    listBadge: 'text-danger bg-danger/10',
    detailBadge: 'bg-danger/10 text-danger border-danger/20'
  },
  warning: {
    marker: 'bg-warning',
    listBadge: 'text-warning bg-warning/10',
    detailBadge: 'bg-warning/10 text-warning border-warning/20'
  },
  info: {
    marker: 'bg-primary',
    listBadge: 'text-primary bg-primary/10',
    detailBadge: 'bg-primary/10 text-primary border-primary/20'
  },
  debug: {
    marker: 'bg-slate-500',
    listBadge: 'text-slate-600 bg-slate-500/10 dark:text-slate-300',
    detailBadge:
      'bg-slate-500/10 text-slate-600 border-dashed border-slate-500/35 dark:text-slate-300'
  }
}

const DEFAULT_LOG_TYPE_STYLE = {
  marker: 'bg-default',
  listBadge: 'text-foreground/75 bg-default/10',
  detailBadge: 'bg-default/10 text-foreground/75 border-default/20'
}

function getLogTypeStyle(type: string) {
  return LOG_TYPE_STYLES[type] ?? DEFAULT_LOG_TYPE_STYLE
}

export function getLogTypeMarkerClass(type: string): string {
  return getLogTypeStyle(type).marker
}

export function getLogTypeBadgeClass(type: string, variant: 'list' | 'detail'): string {
  const style = getLogTypeStyle(type)
  return variant === 'list' ? style.listBadge : style.detailBadge
}

const LOG_TAG_TONES: Record<string, { border: string; fill: string }> = {
  TCP: {
    border: 'border-sky-500/30',
    fill: 'text-sky-600 bg-sky-500/10 dark:text-sky-300'
  },
  UDP: {
    border: 'border-indigo-500/30',
    fill: 'text-indigo-600 bg-indigo-500/10 dark:text-indigo-300'
  },
  DNS: {
    border: 'border-emerald-500/30',
    fill: 'text-emerald-600 bg-emerald-500/10 dark:text-emerald-300'
  },
  TUN: {
    border: 'border-amber-500/30',
    fill: 'text-amber-600 bg-amber-500/10 dark:text-amber-300'
  },
  RULE: {
    border: 'border-purple-500/30',
    fill: 'text-purple-600 bg-purple-500/10 dark:text-purple-300'
  },
  SNIFFER: {
    border: 'border-rose-500/30',
    fill: 'text-rose-600 bg-rose-500/10 dark:text-rose-300'
  }
}

const DEFAULT_LOG_TAG_TONE = {
  border: 'border-default-300/40',
  fill: 'text-foreground/80 bg-default-100/60 dark:bg-white/[0.08]'
}

export function getLogTagBadgeClass(tag: string, variant: 'list' | 'detail' = 'detail'): string {
  const tone = LOG_TAG_TONES[tag.toUpperCase()] ?? DEFAULT_LOG_TAG_TONE
  return variant === 'list' ? tone.fill : `${tone.border} ${tone.fill}`
}

export interface ParsedLogPayload {
  tag: string | null
  rest: string
  quickFilterToken: string | null
}

const PARSED_LOG_PAYLOAD_CACHE_LIMIT = 600
const parsedLogPayloadCache = new Map<string, ParsedLogPayload>()

/**
 * 解析日志正文中的模块前缀与可快速过滤的关键字（优先进程名，其次模块名）。
 */
export function parseLogPayload(payload: string): ParsedLogPayload {
  const cached = parsedLogPayloadCache.get(payload)
  if (cached) {
    return cached
  }

  const tagMatch = payload.match(/^\[([A-Za-z0-9_-]+)\]\s*(.*)$/)
  const tag = tagMatch ? tagMatch[1] : null
  const rest = tagMatch ? tagMatch[2] : payload

  const processMatch = rest.match(/\(([^()\s]+\.[A-Za-z0-9]+)\)/)
  const quickFilterToken = processMatch ? processMatch[1] : tag

  const parsed: ParsedLogPayload = { tag, rest, quickFilterToken }
  if (parsedLogPayloadCache.size >= PARSED_LOG_PAYLOAD_CACHE_LIMIT) {
    const oldestKey = parsedLogPayloadCache.keys().next().value
    if (oldestKey !== undefined) {
      parsedLogPayloadCache.delete(oldestKey)
    }
  }
  parsedLogPayloadCache.set(payload, parsed)
  return parsed
}

/**
 * 延迟格式化完整日志时间戳，避免后台缓冲高流量日志时反复调用 Intl/toLocaleString。
 */
export function formatFullLogTime(log: Pick<ControllerLog, 'time' | 'timestamp'>): string {
  if (log.time) return log.time
  if (typeof log.timestamp === 'number' && Number.isFinite(log.timestamp)) {
    return new Date(log.timestamp).toLocaleString()
  }
  return ''
}

/**
 * 列表行内使用短时间（HH:mm:ss 或 HH:mm:ss.SSS），保留完整时间用于详情与悬浮提示。
 */
export function formatDisplayLogTime(time?: string, shortTime?: string): string {
  if (shortTime) return shortTime
  if (!time) return ''
  const match = time.match(/(\d{1,2}:\d{2}:\d{2}(?:\.\d{1,3})?)$/)
  return match ? match[1] : time
}
