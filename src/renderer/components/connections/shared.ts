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

const NODE_BADGE_BASE_CLASS = 'inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border'

/** Return semantic pill styles for outbound node names (DIRECT / REJECT / Proxy). */
export function getNodeBadgeClass(chainName?: string): string {
  const normalized = (chainName || '').trim().toUpperCase()
  if (normalized === 'DIRECT') {
    return `${NODE_BADGE_BASE_CLASS} border-default-200/80 dark:border-white/[0.08] bg-default-100/70 dark:bg-white/[0.055] text-foreground/80`
  }
  if (normalized === 'REJECT' || normalized === 'REJECT-DROP') {
    return `${NODE_BADGE_BASE_CLASS} border-danger/20 bg-danger/[0.07] text-danger`
  }
  return `${NODE_BADGE_BASE_CLASS} border-primary/20 bg-primary/[0.07] text-primary dark:text-primary-400`
}
