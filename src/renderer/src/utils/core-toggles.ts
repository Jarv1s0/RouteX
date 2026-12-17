import { triggerSysProxy } from '@renderer/api/mihomo'
import { checkElevateTask } from '@renderer/api/service'
import { applyConfigChange } from './core-restart'
import { platform } from './init'

export class TunPermissionError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'TunPermissionError'
  }
}

export async function ensureTunStartPermission(options: {
  corePermissionMode?: AppConfig['corePermissionMode']
  permissionErrorMessage: string
  isDev?: boolean
}): Promise<void> {
  const isDev = options.isDev ?? import.meta.env.DEV
  if (platform !== 'win32' || isDev || options.corePermissionMode === 'service') {
    return
  }

  const hasElevateTask = await checkElevateTask()
  if (!hasElevateTask) {
    throw new TunPermissionError(options.permissionErrorMessage)
  }
}

export async function toggleTunMode(options: {
  enable: boolean
  corePermissionMode?: AppConfig['corePermissionMode']
  permissionErrorMessage: string
  isDev?: boolean
}): Promise<void> {
  if (options.enable) {
    await ensureTunStartPermission({
      corePermissionMode: options.corePermissionMode,
      permissionErrorMessage: options.permissionErrorMessage,
      isDev: options.isDev
    })
  }

  const core = options.enable
    ? { tun: { enable: true }, dns: { enable: true } }
    : { tun: { enable: false } }
  await applyConfigChange({ core, restart: true })
}

export async function toggleSysProxyWithRollback(options: {
  enable: boolean
  onlyActiveDevice: boolean
  patchAppConfig: (patch: Partial<AppConfig>) => Promise<void>
}): Promise<void> {
  await triggerSysProxy(options.enable, options.onlyActiveDevice)
  try {
    await options.patchAppConfig({ sysProxy: { enable: options.enable } })
  } catch (error) {
    // 持久化 sysProxy 配置失败时补偿回滚系统代理，防止系统代理与 UI 状态分裂
    try {
      await triggerSysProxy(!options.enable, options.onlyActiveDevice)
    } catch {
      // ignore rollback error so caller observes original persistence error
    }
    throw error
  }
}
