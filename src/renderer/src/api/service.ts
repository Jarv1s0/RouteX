import { C, invokeTyped } from '@renderer/utils/ipc-core'
import type { ServiceStatusValue } from '../../../shared/ipc-contract'

export async function manualGrantCorePermition(
  cores?: ('mihomo' | 'mihomo-alpha')[]
): Promise<void> {
  return invokeTyped(C.manualGrantCorePermition, cores)
}

export async function checkCorePermission(): Promise<{
  mihomo: boolean
  'mihomo-alpha': boolean
}> {
  return invokeTyped(C.checkCorePermission)
}

export async function checkElevateTask(): Promise<boolean> {
  return invokeTyped(C.checkElevateTask)
}

export async function deleteElevateTask(): Promise<void> {
  return invokeTyped(C.deleteElevateTask)
}

export async function revokeCorePermission(cores?: ('mihomo' | 'mihomo-alpha')[]): Promise<void> {
  return invokeTyped(C.revokeCorePermission, cores)
}

export async function serviceStatus(): Promise<ServiceStatusValue> {
  return invokeTyped(C.serviceStatus)
}

export async function testServiceConnection(): Promise<boolean> {
  return invokeTyped(C.testServiceConnection)
}

export async function initService(): Promise<void> {
  return invokeTyped(C.initService)
}

export async function installService(): Promise<void> {
  return invokeTyped(C.installService)
}

export async function uninstallService(): Promise<void> {
  return invokeTyped(C.uninstallService)
}

export async function startService(): Promise<void> {
  return invokeTyped(C.startService)
}

export async function restartService(): Promise<void> {
  return invokeTyped(C.restartService)
}

export async function stopService(): Promise<void> {
  return invokeTyped(C.stopService)
}

export async function findSystemMihomo(): Promise<string[]> {
  return invokeTyped(C.findSystemMihomo)
}
