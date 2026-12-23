import {
  isValidDnsServer,
  isValidDomainWildcard,
  isValidIPv4Cidr,
  isValidIPv6Cidr,
  isValidListenAddress
} from './validate'

export interface DnsEditorValues {
  listen: string
  ipv6: boolean
  ipv6Timeout: string
  preferH3: boolean
  useHosts: boolean
  enhancedMode: 'normal' | 'fake-ip' | 'redir-host'
  fakeIPRange: string
  fakeIPRange6: string
  fakeIPFilter: string[]
  fakeIPFilterMode: 'blacklist' | 'whitelist' | 'rule'
  useSystemHosts: boolean
  respectRules: boolean
  defaultNameserver: string[]
  nameserver: string[]
  fallback: string[]
  fallbackFilter: Record<string, boolean | string | string[]>
  proxyServerNameserver: string[]
  directNameserver: string[]
  directNameserverFollowPolicy: boolean
  nameserverPolicy: Record<string, string | string[]>
  cacheAlgorithm: string
  hosts?: Array<{ domain: string; value: string | string[] }>
  controlDns: boolean
}

const DNS_SERVER_LIST_KEYS = [
  'defaultNameserver',
  'nameserver',
  'fallback',
  'proxyServerNameserver',
  'directNameserver'
] as const

const FALLBACK_FILTER_LIST_KEYS = ['ipcidr', 'domain', 'geosite'] as const

export function isDnsEditorValuesValid(values: DnsEditorValues): boolean {
  if (!values.controlDns) return true

  if (values.listen.trim() && !isValidListenAddress(values.listen).ok) {
    return false
  }

  const ipv6Timeout = values.ipv6Timeout.trim()
  if (ipv6Timeout && (!/^[1-9]\d*$/.test(ipv6Timeout) || !Number.isSafeInteger(Number(ipv6Timeout)))) {
    return false
  }

  if (values.enhancedMode === 'fake-ip') {
    if (!isValidIPv4Cidr(values.fakeIPRange).ok) return false
    if (values.ipv6 && !isValidIPv6Cidr(values.fakeIPRange6).ok) return false
    if (values.fakeIPFilter.some((item) => !isValidDomainWildcard(item).ok)) return false
  }

  for (const key of DNS_SERVER_LIST_KEYS) {
    const isDefault = key === 'defaultNameserver'
    if (values[key].some((item) => !isValidDnsServer(item, isDefault).ok)) {
      return false
    }
  }

  for (const [domain, servers] of Object.entries(values.nameserverPolicy)) {
    if (!isValidDomainWildcard(domain).ok) return false
    const list = Array.isArray(servers)
      ? servers
      : servers
          .split(',')
          .map((value) => value.trim())
          .filter(Boolean)
    if (list.length === 0 || list.some((server) => !isValidDnsServer(server).ok)) {
      return false
    }
  }

  for (const key of FALLBACK_FILTER_LIST_KEYS) {
    const entries = values.fallbackFilter[key]
    if (entries === undefined) continue
    if (!Array.isArray(entries)) return false
    const invalid = entries.some((entry) => {
      if (key === 'ipcidr') {
        return !entry.trim() || (!isValidIPv4Cidr(entry).ok && !isValidIPv6Cidr(entry).ok)
      }
      if (key === 'domain') {
        return !isValidDomainWildcard(entry).ok
      }
      return !entry.trim()
    })
    if (invalid) return false
  }

  if (values.useHosts && values.hosts?.some((host) => !isValidDomainWildcard(host.domain).ok)) {
    return false
  }

  return true
}
