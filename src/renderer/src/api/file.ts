import { C, invokeTyped } from '@renderer/utils/ipc-core'
import { isTauriVirtualFile, pickTauriFiles, readTauriVirtualFile } from '@renderer/api/desktop'

export async function invokeWithTauriFallback<T>(
  primary: () => Promise<T>,
  fallback: () => T | Promise<T>,
  useTauriFallback = true
): Promise<T> {
  if (!useTauriFallback) {
    return primary()
  }

  try {
    return await primary()
  } catch {
    return fallback()
  }
}

export async function getFilePath(ext: string[]): Promise<string[] | undefined> {
  return invokeWithTauriFallback(
    () => invokeTyped(C.getFilePath, ext),
    () => pickTauriFiles(ext)
  )
}

export async function saveFile(
  content: string,
  defaultName: string,
  ext: string
): Promise<boolean> {
  return invokeWithTauriFallback(
    () => invokeTyped(C.saveFile, content, defaultName, ext),
    () => {
      const blob = new Blob([content], { type: 'text/plain;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = defaultName.endsWith(`.${ext}`) ? defaultName : `${defaultName}.${ext}`
      anchor.click()
      URL.revokeObjectURL(url)
      return true
    }
  )
}

export async function readTextFile(filePath: string): Promise<string> {
  if (isTauriVirtualFile(filePath)) {
    return (await readTauriVirtualFile(filePath)) || ''
  }

  return invokeTyped(C.readTextFile, filePath)
}

export async function getFileStr(id: string): Promise<string> {
  return invokeTyped(C.getFileStr, id)
}

export async function setFileStr(id: string, str: string): Promise<void> {
  return invokeTyped(C.setFileStr, id, str)
}

export async function convertMrsRuleset(path: string, behavior: string): Promise<string> {
  return invokeTyped(C.convertMrsRuleset, path, behavior)
}

export async function openFile(
  type: 'profile' | 'override',
  id: string,
  ext?: 'yaml' | 'js'
): Promise<void> {
  return invokeTyped(C.openFile, type, id, ext)
}
