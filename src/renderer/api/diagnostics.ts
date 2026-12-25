import { C, invokeTyped } from '@renderer/utils/ipc-core'
import type { AiDiagnosticBundleResult } from '@shared/ipc-contract'

export type { AiDiagnosticBundleResult }

export async function exportAiDiagnosticBundle(): Promise<AiDiagnosticBundleResult> {
  return invokeTyped(C.exportAiDiagnosticBundle)
}
