import type { IpInfoQuery, IpInfoResult } from './contract-types'

export interface NetworkIpcInvokeContract {
  checkStreamingUnlock: {
    args: [service: string]
    result: { status: 'unlocked' | 'locked' | 'error'; region?: string; error?: string }
  }
  fetchBatchIpInfo: { args: [queries: IpInfoQuery[]]; result: IpInfoResult[] }
  fetchIpInfo: { args: []; result: IpInfoResult }
  fetchIpInfoQuery: { args: [query: string]; result: IpInfoResult }
  httpGet: {
    args: [url: string, timeout?: number]
    result: { status: number; data: string; headers: Record<string, string>; error?: string }
  }
  testConnectivity: {
    args: [url: string, timeout?: number]
    result: { success: boolean; latency: number; status?: number; error?: string }
  }
  testRuleMatch: {
    args: [domain: string]
    result: { rule: string; rulePayload: string; proxy: string } | null
  }
}
