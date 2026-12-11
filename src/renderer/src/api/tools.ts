import { C, invokeRawTyped, invokeTyped } from '@renderer/utils/ipc-core'
import type { IpInfoQuery, IpInfoResult } from '../../../shared/ipc-contract'

export type { IpInfoResult }

let fetchIpInfoPromise: Promise<IpInfoResult> | null = null
let lastFetchIpInfoAt = 0
let lastFetchIpInfoResult: IpInfoResult | null = null

const FETCH_IP_INFO_CACHE_MS = 15 * 1000

export async function fetchIpInfo(force = false): Promise<IpInfoResult> {
  const now = Date.now()
  if (!force && lastFetchIpInfoResult && now - lastFetchIpInfoAt < FETCH_IP_INFO_CACHE_MS) {
    return lastFetchIpInfoResult
  }

  if (!force && fetchIpInfoPromise) {
    return fetchIpInfoPromise
  }

  fetchIpInfoPromise = invokeTyped(C.fetchIpInfo)
    .then((result) => {
      if (result.status === 'success') {
        lastFetchIpInfoAt = Date.now()
        lastFetchIpInfoResult = result
      }
      return result
    })
    .finally(() => {
      fetchIpInfoPromise = null
    })

  return fetchIpInfoPromise
}

export async function fetchBatchIpInfo(queries: IpInfoQuery[]): Promise<IpInfoResult[]> {
  return invokeTyped(C.fetchBatchIpInfo, queries)
}

export async function fetchIpInfoQuery(query: string): Promise<IpInfoResult> {
  return invokeTyped(C.fetchIpInfoQuery, query)
}

export async function testRuleMatch(
  domain: string
): Promise<{ rule: string; rulePayload: string; proxy: string } | null> {
  return invokeTyped(C.testRuleMatch, domain)
}

export async function testConnectivity(
  url: string,
  timeout?: number
): Promise<{ success: boolean; latency: number; status?: number; error?: string }> {
  return invokeRawTyped(C.testConnectivity, url, timeout)
}

export async function checkStreamingUnlock(service: string): Promise<{
  status: 'unlocked' | 'locked' | 'error'
  region?: string
  error?: string
}> {
  return invokeRawTyped(C.checkStreamingUnlock, service)
}

export async function httpGet(
  url: string,
  timeout?: number
): Promise<{ status: number; data: string; headers: Record<string, string>; error?: string }> {
  return invokeRawTyped(C.httpGet, url, timeout)
}
