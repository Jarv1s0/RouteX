import { C, invokeTyped } from '@renderer/utils/ipc-core'

export async function webdavBackup(): Promise<boolean> {
  return invokeTyped(C.webdavBackup)
}

export async function webdavRestore(filename: string): Promise<void> {
  return invokeTyped(C.webdavRestore, filename)
}

export async function listWebdavBackups(): Promise<string[]> {
  return invokeTyped(C.listWebdavBackups)
}

export async function webdavDelete(filename: string): Promise<void> {
  return invokeTyped(C.webdavDelete, filename)
}
