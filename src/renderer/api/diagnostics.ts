import { C, invokeTyped } from '@renderer/utils/ipc-core'
import type { AiDiagnosticBundleResult } from '@shared/ipc-contract'

export type { AiDiagnosticBundleResult }

export async function exportAiDiagnosticBundle(options?: {
  viewLogs?: string[]
}): Promise<AiDiagnosticBundleResult> {
  return options
    ? invokeTyped(C.exportAiDiagnosticBundle, options)
    : invokeTyped(C.exportAiDiagnosticBundle)
}
