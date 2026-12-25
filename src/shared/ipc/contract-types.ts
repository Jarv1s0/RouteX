export type ConfigPatch<T> = T extends readonly unknown[]
  ? T
  : T extends object
    ? { [K in keyof T]?: ConfigPatch<T[K]> | null }
    : T

export interface ConfigChange {
  app?: Partial<AppConfig>
  core?: ConfigPatch<MihomoConfig>
  restart?: boolean
}

export interface TrafficStats {
  hourly: { hour: string; upload: number; download: number }[]
  daily: { date: string; upload: number; download: number }[]
  lastUpdate: number
  sessionUpload: number
  sessionDownload: number
}

export interface NetworkHealthStats {
  currentLatency: number
  currentDnsLatency: number
  avgLatency: number
  maxLatency: number
  minLatency: number
  jitter: number
  packetLoss: number
  uptime: number
  testCount: number
  failCount: number
}

export interface ThemeEntry {
  key: string
  label: string
  content: string
}

export type ServiceStatusValue = 'running' | 'stopped' | 'not-installed' | 'unknown' | 'need-init'

export type GeoDataKey = 'geoip' | 'geosite' | 'mmdb' | 'asn'

export interface GeoDataStatusItem {
  key: GeoDataKey
  available: boolean
}

export interface GeoDataDownloadStatusEvent {
  key: GeoDataKey
  status: 'downloading' | 'verifying' | 'completed' | 'failed' | 'cancelled'
  downloadedBytes: number
  totalBytes?: number
  progress: number
  source: string
  attempt: number
  error?: string
}

export interface AiDiagnosticRedactionStats {
  redactedProxies: number
  redactedUrls: number
  redactedSecrets: number
  redactedPaths: number
  bytes: number
}

export interface AiDiagnosticBundleResult {
  markdown: string
  stats: AiDiagnosticRedactionStats
}
