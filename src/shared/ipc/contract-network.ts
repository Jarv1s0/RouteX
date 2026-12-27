import type { AiDiagnosticBundleResult } from './contract-types'

export interface NetworkIpcInvokeContract {
  exportAiDiagnosticBundle: {
    args: [options?: { viewLogs?: string[] }]
    result: AiDiagnosticBundleResult
  }
}
