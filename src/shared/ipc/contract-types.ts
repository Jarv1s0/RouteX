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

export interface IpInfoQuery {
  query: string
  lang?: string
}

export interface IpInfoResult {
  status: string
  message?: string
  query?: string
  resolvedIp?: string
  country?: string
  countryCode?: string
  region?: string
  regionName?: string
  city?: string
  zip?: string
  lat?: number
  lon?: number
  timezone?: string
  isp?: string
  org?: string
  as?: string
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
  sizeBytes?: number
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
