import {
  isExpectedMihomoUnavailableError,
  reloadCoreConfig,
  restartCore,
  syncAppliedCoreConfig
} from '@renderer/api/mihomo'
import { applyConfig } from '@renderer/api/app'
import { notifyError } from './notify'
import { createQueuedAsyncRunner } from './queued-async-runner'
import { translate } from '@renderer/i18n'
import { useAppStore } from '@renderer/store/use-app-store'
import { useControledMihomoStore } from '@renderer/store/use-controled-mihomo-store'

import type { ConfigChange } from '../../../shared/ipc-contract'
export type { ConfigChange } from '../../../shared/ipc-contract'

// Persist, validate and apply under one backend lock. Reconcile from disk even
// after failure, since the backend may have restored an earlier configuration.
export async function applyConfigChange(change: ConfigChange): Promise<void> {
  try {
    const result = await applyConfig(change)
    syncAppliedCoreConfig(result)
  } finally {
    await Promise.allSettled([
      useAppStore.getState().fetchAppConfig(),
      useControledMihomoStore.getState().fetchControledMihomoConfig(true)
    ])
  }
}

function shouldFallbackToRestart(error: unknown): boolean {
  const message = String(error ?? '')
  return (
    isExpectedMihomoUnavailableError(error) ||
    message.includes('Mihomo core is not running') ||
    message.includes('Mihomo config path is not available') ||
    message.includes('Mihomo work dir is not available')
  )
}

async function applyCoreConfigChange(): Promise<void> {
  const shouldHotReload =
    (await useAppStore.getState().ensureAppConfig())?.hotReloadCoreOnSave ?? true
  if (!shouldHotReload) {
    await restartCore()
  } else {
    try {
      await reloadCoreConfig(true)
    } catch (error) {
      if (!shouldFallbackToRestart(error)) {
        throw error
      }
      await restartCore()
    }
  }
}

export function restartCoreInBackground(errorTitle = translate('common.applyConfigFailed')): void {
  void applyCoreConfigChange().catch((error) => {
    notifyError(error, { title: errorTitle })
  })
}

export function createQueuedCoreRestartRunner(
  errorTitle = translate('common.applyConfigFailed')
): () => void {
  return createQueuedAsyncRunner(applyCoreConfigChange, (error) => {
    notifyError(error, { title: errorTitle })
  })
}
