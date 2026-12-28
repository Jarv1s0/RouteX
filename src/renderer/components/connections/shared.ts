export type ConnectionTab = 'active' | 'closed'
export type ConnectionViewMode = 'list' | 'table'
export type ConnectionRouteFilter = 'all' | 'proxy' | 'direct'
export type ConnectionNetworkFilter = 'all' | 'tcp' | 'udp'
export interface ConnectionQuickFilter {
  route: ConnectionRouteFilter
  network: ConnectionNetworkFilter
}
export const DEFAULT_CONNECTION_QUICK_FILTER: ConnectionQuickFilter = {
  route: 'all',
  network: 'all'
}
export type ConnectionOrderBy =
  | 'time'
  | 'upload'
  | 'download'
  | 'uploadSpeed'
  | 'downloadSpeed'
  | 'process'
  | 'type'
  | 'rule'

export interface VisibleRange {
  startIndex: number
  endIndex: number
}

export const INITIAL_VISIBLE_RANGE: VisibleRange = { startIndex: 0, endIndex: 11 }
export const RESOURCE_PRELOAD_BUFFER = 4

export const CONNECTION_TABLE_SORT_COLUMNS: Record<string, ConnectionOrderBy> = {
  time: 'time',
  upload: 'upload',
  download: 'download',
  uploadSpeed: 'uploadSpeed',
  downloadSpeed: 'downloadSpeed',
  process: 'process',
  type: 'type',
  rule: 'rule'
}

export function getConnectionHideRule(
  connection: Pick<ControllerConnectionDetail, 'metadata'>
): string {
  return `${connection.metadata.process || 'unknown'}:${connection.metadata.host || connection.metadata.destinationIP || 'unknown'}`
}

const NODE_BADGE_BASE_CLASS = 'inline-flex items-center gap-1 px-1.5 py-[1px] rounded-md'

/** Return semantic soft badge styles for outbound node names (DIRECT / REJECT / Proxy). */
export function getNodeBadgeClass(chainName?: string): string {
  const normalized = (chainName || '').trim().toUpperCase()
  if (normalized === 'DIRECT') {
    return `${NODE_BADGE_BASE_CLASS} bg-default-200/55 dark:bg-white/[0.06] text-foreground/70 dark:text-foreground/75`
  }
  if (normalized === 'REJECT' || normalized === 'REJECT-DROP') {
    return `${NODE_BADGE_BASE_CLASS} bg-danger/[0.08] dark:bg-danger/[0.14] text-danger/90 dark:text-danger-400`
  }
  return `${NODE_BADGE_BASE_CLASS} bg-primary/[0.07] dark:bg-primary/[0.13] text-primary/90 dark:text-primary-400`
}
