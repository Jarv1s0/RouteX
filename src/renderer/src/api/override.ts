import { C, invokeTyped } from '@renderer/utils/ipc-core'

export async function getOverrideConfig(force = false): Promise<OverrideConfig> {
  return invokeTyped(C.getOverrideConfig, force)
}

export async function setOverrideConfig(config: OverrideConfig): Promise<void> {
  return invokeTyped(C.setOverrideConfig, config)
}

export async function getOverrideItem(id: string): Promise<OverrideItem | undefined> {
  return invokeTyped(C.getOverrideItem, id)
}

export async function addOverrideItem(item: Partial<OverrideItem>): Promise<void> {
  return invokeTyped(C.addOverrideItem, item)
}

export async function removeOverrideItem(id: string): Promise<void> {
  return invokeTyped(C.removeOverrideItem, id)
}

export async function updateOverrideItem(item: OverrideItem): Promise<void> {
  return invokeTyped(C.updateOverrideItem, item)
}

export async function getOverride(id: string, ext: 'js' | 'yaml' | 'log'): Promise<string> {
  return invokeTyped(C.getOverride, id, ext)
}

export async function canRollbackOverride(id: string, ext: 'js' | 'yaml'): Promise<boolean> {
  return invokeTyped(C.canRollbackOverride, id, ext)
}

export async function rollbackOverride(id: string, ext: 'js' | 'yaml'): Promise<void> {
  return invokeTyped(C.rollbackOverride, id, ext)
}

export async function setOverride(id: string, ext: 'js' | 'yaml', str: string): Promise<void> {
  return invokeTyped(C.setOverride, id, ext, str)
}

export async function getOverrideProfileStr(): Promise<string> {
  return invokeTyped(C.getOverrideProfileStr)
}
