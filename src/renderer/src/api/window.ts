import { C, invokeTyped } from '@renderer/utils/ipc-core'

export async function showContextMenu(): Promise<void> {
  return invokeTyped(C.showContextMenu)
}

export async function showMainWindow(): Promise<void> {
  return invokeTyped(C.showMainWindow)
}

export async function closeMainWindow(): Promise<void> {
  return invokeTyped(C.closeMainWindow)
}

export async function triggerMainWindow(): Promise<void> {
  return invokeTyped(C.triggerMainWindow)
}

export async function windowMin(): Promise<void> {
  return invokeTyped(C.windowMin)
}

export async function windowMax(): Promise<void> {
  return invokeTyped(C.windowMax)
}

export async function setAlwaysOnTop(alwaysOnTop: boolean): Promise<void> {
  return invokeTyped(C.setAlwaysOnTop, alwaysOnTop)
}

export async function isAlwaysOnTop(): Promise<boolean> {
  return invokeTyped(C.isAlwaysOnTop)
}

export async function showTrayIcon(): Promise<void> {
  return invokeTyped(C.showTrayIcon)
}

export async function closeTrayIcon(): Promise<void> {
  return invokeTyped(C.closeTrayIcon)
}

export async function setDockVisible(visible: boolean): Promise<void> {
  return invokeTyped(C.setDockVisible, visible)
}

export async function showFloatingWindow(): Promise<void> {
  return invokeTyped(C.showFloatingWindow)
}

export async function closeFloatingWindow(): Promise<void> {
  return invokeTyped(C.closeFloatingWindow)
}
