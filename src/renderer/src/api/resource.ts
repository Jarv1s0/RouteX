import { C, invokeTyped } from '@renderer/utils/ipc-core'
import { resolveIconImageSrc } from '@renderer/components/base/remote-image'

function isDirectResource(value: string): boolean {
  return /^data:/i.test(value) || /^https?:\/\//i.test(value)
}

function isDataResource(value: string): boolean {
  return /^data:/i.test(value)
}

export async function getAppName(appPath: string): Promise<string> {
  return invokeTyped(C.getAppName, appPath)
}

export async function getImageDataURL(url: string): Promise<string> {
  if (isDataResource(url)) {
    return url
  }

  if (url.trim().startsWith('<svg')) {
    return resolveIconImageSrc(url)
  }

  return invokeTyped(C.getImageDataURL, url)
}

export async function getIconDataURL(appPath: string): Promise<string> {
  if (isDirectResource(appPath)) {
    return appPath
  }

  return invokeTyped(C.getIconDataURL, appPath)
}

export async function getIconDataURLs(appPaths: string[]): Promise<Record<string, string>> {
  const nextIcons: Record<string, string> = {}
  const pendingPaths: string[] = []

  appPaths.forEach((appPath) => {
    if (!appPath) {
      return
    }

    if (isDirectResource(appPath)) {
      nextIcons[appPath] = appPath
      return
    }

    pendingPaths.push(appPath)
  })

  if (pendingPaths.length === 0) {
    return nextIcons
  }

  const resolved = await invokeTyped(C.getIconDataURLs, pendingPaths)
  return { ...nextIcons, ...resolved }
}
