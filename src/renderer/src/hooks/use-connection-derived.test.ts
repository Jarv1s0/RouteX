// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_CONNECTION_QUICK_FILTER,
  type ConnectionQuickFilter
} from '@renderer/components/connections/shared'
import { useDerivedConnections } from './use-connection-derived'

function makeConnection(
  id: string,
  network: 'tcp' | 'udp',
  chains: string[],
  host = 'example.com'
): ControllerConnectionDetail {
  return {
    id,
    upload: 0,
    download: 0,
    start: '2026-12-08T12:00:00Z',
    chains,
    rule: 'MATCH',
    rulePayload: '',
    metadata: {
      network,
      type: 'HTTP',
      sourceIP: '127.0.0.1',
      destinationIP: '1.1.1.1',
      sourcePort: '1234',
      destinationPort: '443',
      host,
      dnsMode: 'normal',
      process: 'chrome.exe',
      processPath: '',
      specialProxy: '',
      specialRules: '',
      remoteDestination: '',
      uid: 0,
      dscp: 0,
      sourceGeoIP: [],
      destinationGeoIP: [],
      sourceIPASN: '',
      destinationIPASN: '',
      inboundIP: '',
      inboundPort: '',
      inboundName: '',
      inboundUser: '',
      sniffHost: ''
    },
    isActive: true,
    downloadSpeed: 0,
    uploadSpeed: 0
  }
}

const sampleConnections = [
  makeConnection('proxy-tcp', 'tcp', ['HK-01', 'Proxy'], 'api.github.com'),
  makeConnection('direct-tcp', 'tcp', ['DIRECT'], 'localhost.local'),
  makeConnection('proxy-udp', 'udp', ['US-01', 'Proxy'], 'dns.google'),
  makeConnection('reject-tcp', 'tcp', ['REJECT'], 'ads.example')
]

describe('useDerivedConnections', () => {
  it('filters connections by orthogonal quickFilter dimensions and reports counts', () => {
    const baseInput = {
      activeConnections: sampleConnections,
      closedConnections: [],
      tab: 'active' as const,
      filter: '',
      showHidden: false,
      hiddenRules: new Set<string>()
    }

    const { result, rerender } = renderHook(
      ({ quickFilter, filter }: { quickFilter: ConnectionQuickFilter; filter: string }) =>
        useDerivedConnections({ ...baseInput, quickFilter, filter }),
      { initialProps: { quickFilter: DEFAULT_CONNECTION_QUICK_FILTER, filter: '' } }
    )

    expect(result.current.totalCount).toBe(4)
    expect(result.current.quickFilterCounts).toEqual({
      route: { all: 4, proxy: 2, direct: 1 },
      network: { all: 4, tcp: 3, udp: 1 }
    })
    expect(result.current.filteredConnections.map((c) => c.id)).toEqual([
      'proxy-tcp',
      'direct-tcp',
      'proxy-udp',
      'reject-tcp'
    ])

    rerender({ quickFilter: { route: 'proxy', network: 'all' }, filter: '' })
    expect(result.current.totalCount).toBe(4)
    expect(result.current.quickFilterCounts.network).toEqual({ all: 2, tcp: 1, udp: 1 })
    expect(result.current.filteredConnections.map((c) => c.id)).toEqual([
      'proxy-tcp',
      'proxy-udp'
    ])

    rerender({ quickFilter: { route: 'proxy', network: 'udp' }, filter: '' })
    expect(result.current.filteredConnections.map((c) => c.id)).toEqual(['proxy-udp'])

    rerender({ quickFilter: { route: 'direct', network: 'all' }, filter: '' })
    expect(result.current.filteredConnections.map((c) => c.id)).toEqual(['direct-tcp'])

    rerender({ quickFilter: { route: 'all', network: 'tcp' }, filter: 'github' })
    expect(result.current.filteredConnections.map((c) => c.id)).toEqual(['proxy-tcp'])
  })
})
