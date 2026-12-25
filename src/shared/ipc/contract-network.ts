import type { AiDiagnosticBundleResult } from './contract-types'

export interface NetworkIpcInvokeContract {
  exportAiDiagnosticBundle: { args: []; result: AiDiagnosticBundleResult }
}
