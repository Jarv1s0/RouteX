import { C, invokeTyped } from '@renderer/utils/ipc-core'

export async function getChainsConfig(force = false): Promise<ChainsConfig> {
  return invokeTyped(C.getChainsConfig, force)
}

export async function getAllChains(): Promise<ChainItem[]> {
  return invokeTyped(C.getAllChains)
}

export async function addChainItem(item: Partial<ChainItem>): Promise<ChainItem> {
  return invokeTyped(C.addChainItem, item)
}

export async function updateChainItem(item: ChainItem): Promise<void> {
  return invokeTyped(C.updateChainItem, item)
}

export async function removeChainItem(id: string): Promise<void> {
  return invokeTyped(C.removeChainItem, id)
}
