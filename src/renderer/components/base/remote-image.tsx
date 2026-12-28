import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { getImageDataURL } from '@renderer/api/resource'

const REMOTE_IMAGE_CACHE_PREFIX = 'routex:remote-image:'
const REMOTE_IMAGE_MEMORY_CACHE_LIMIT = 64
const memoryCache = new Map<string, string>()
const pendingRequests = new Map<string, Promise<string>>()

const DEFAULT_FALLBACK_SRC =
  'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="%23888"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 17.93c-3.95-.49-7-3.85-7-7.93 0-.62.08-1.21.21-1.79L9 15v1c0 1.1.9 2 2 2v1.93zm6.9-2.54c-.26-.81-1-1.39-1.9-1.39h-1v-3c0-.55-.45-1-1-1H8v-2h2c.55 0 1-.45 1-1V7h2c1.1 0 2-.9 2-2v-.41c2.93 1.19 5 4.06 5 7.41 0 2.08-.8 3.97-2.1 5.39z"/></svg>'

export function isRemoteImageUrl(value: string): boolean {
  return /^https?:\/\//i.test(value)
}

export function resolveIconImageSrc(src?: string): string {
  const trimmed = src?.trim() || ''
  if (!trimmed) return ''
  if (trimmed.startsWith('<svg')) {
    return `data:image/svg+xml;utf8,${encodeURIComponent(trimmed)}`
  }
  return trimmed
}

function getCacheKey(url: string): string {
  return `${REMOTE_IMAGE_CACHE_PREFIX}${url}`
}

function writeMemoryCache(url: string, dataUrl: string): void {
  memoryCache.delete(url)
  memoryCache.set(url, dataUrl)

  while (memoryCache.size > REMOTE_IMAGE_MEMORY_CACHE_LIMIT) {
    const oldestKey = memoryCache.keys().next().value
    if (oldestKey === undefined) break
    memoryCache.delete(oldestKey)
  }
}

function readCachedRemoteImage(url: string): string | null {
  const cached = memoryCache.get(url)
  if (cached) {
    writeMemoryCache(url, cached)
    return cached
  }

  try {
    const fromStorage = localStorage.getItem(getCacheKey(url))
    if (!fromStorage) return null
    writeMemoryCache(url, fromStorage)
    return fromStorage
  } catch {
    return null
  }
}

function writeCachedRemoteImage(url: string, dataUrl: string): void {
  writeMemoryCache(url, dataUrl)
  try {
    localStorage.setItem(getCacheKey(url), dataUrl)
  } catch {
    // ignore cache write failure
  }
}

async function resolveRemoteImage(url: string): Promise<string> {
  const cached = readCachedRemoteImage(url)
  if (cached) return cached

  const pending = pendingRequests.get(url)
  if (pending) return pending

  const request = getImageDataURL(url)
    .then((dataUrl) => {
      writeCachedRemoteImage(url, dataUrl)
      return dataUrl
    })
    .finally(() => {
      pendingRequests.delete(url)
    })

  pendingRequests.set(url, request)
  return request
}

function getSyncResolvedSrc(normalizedSrc: string, resolveRemote: boolean): string {
  if (!normalizedSrc) return ''
  if (normalizedSrc.startsWith('<svg')) {
    return resolveIconImageSrc(normalizedSrc)
  }
  if (resolveRemote && isRemoteImageUrl(normalizedSrc)) {
    return readCachedRemoteImage(normalizedSrc) ?? ''
  }
  return normalizedSrc
}

export interface ResolvedImageState {
  src: string
  failed: boolean
  onError: () => void
}

/**
 * 统一解析同步（本地路径 / 内联 SVG / 已缓存远程图）与异步（HTTP URL）图标地址，
 * 并在加载失败时提供稳定状态回调。
 */
export function useResolvedImageSrc(
  rawSrc?: string,
  options: { resolveRemote?: boolean } = {}
): ResolvedImageState {
  const resolveRemote = options.resolveRemote ?? true
  const normalizedSrc = useMemo(() => rawSrc?.trim() || '', [rawSrc])
  const syncSrc = useMemo(
    () => getSyncResolvedSrc(normalizedSrc, resolveRemote),
    [normalizedSrc, resolveRemote]
  )
  const [asyncEntry, setAsyncEntry] = useState<{ key: string; dataUrl: string } | null>(null)
  const [failedKey, setFailedKey] = useState<string | null>(null)
  const [previousSource, setPreviousSource] = useState({ normalizedSrc, resolveRemote, syncSrc })

  if (
    previousSource.normalizedSrc !== normalizedSrc ||
    previousSource.resolveRemote !== resolveRemote ||
    previousSource.syncSrc !== syncSrc
  ) {
    setPreviousSource({ normalizedSrc, resolveRemote, syncSrc })
    setFailedKey(null)
  }

  useEffect(() => {
    if (!resolveRemote || !normalizedSrc || !isRemoteImageUrl(normalizedSrc) || syncSrc) {
      return
    }

    let cancelled = false
    void resolveRemoteImage(normalizedSrc)
      .then((dataUrl) => {
        if (!cancelled) {
          setAsyncEntry({ key: normalizedSrc, dataUrl })
          setFailedKey(null)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setFailedKey(normalizedSrc)
        }
      })

    return () => {
      cancelled = true
    }
  }, [normalizedSrc, resolveRemote, syncSrc])

  const failed = Boolean(normalizedSrc) && failedKey === normalizedSrc
  const src = syncSrc || (asyncEntry?.key === normalizedSrc ? asyncEntry.dataUrl : '')

  const onError = useCallback(() => {
    if (normalizedSrc) {
      setFailedKey(normalizedSrc)
    }
  }, [normalizedSrc])

  return { src, failed, onError }
}

interface RemoteImageProps extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src'> {
  src?: string
  fallbackSrc?: string
}

export const RemoteImage: React.FC<RemoteImageProps> = ({
  src,
  fallbackSrc = DEFAULT_FALLBACK_SRC,
  alt = '',
  onError,
  ...props
}) => {
  const resolved = useResolvedImageSrc(src, { resolveRemote: true })
  const displaySrc = !resolved.failed && resolved.src ? resolved.src : fallbackSrc
  const isUsingFallback = displaySrc === fallbackSrc

  return (
    <img
      {...props}
      src={displaySrc}
      alt={alt}
      onError={(event) => {
        if (!isUsingFallback) {
          resolved.onError()
        }
        onError?.(event)
      }}
    />
  )
}
