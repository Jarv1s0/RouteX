import { useEffect, useState } from 'react'
import { isMihomoProcessPath } from '@renderer/utils/mihomo-process'
import { getIconDataURL } from '@renderer/api/resource'
import { readCachedProcessIcon, writeCachedProcessIcon } from '@renderer/hooks/use-resource-queue'

export function useProcessIcon(process?: string, processPath?: string) {
  const useMihomoIcon = isMihomoProcessPath(processPath) || isMihomoProcessPath(process)
  const cachedIcon =
    !useMihomoIcon && processPath ? (readCachedProcessIcon(processPath) ?? '') : ''
  const [loadedIcon, setLoadedIcon] = useState<{ processPath: string; url: string } | null>(null)
  const processIconUrl =
    !processPath || useMihomoIcon
      ? ''
      : cachedIcon || (loadedIcon?.processPath === processPath ? loadedIcon.url : '')

  useEffect(() => {
    let disposed = false

    if (!processPath || useMihomoIcon) {
      return
    }

    const fromCache = readCachedProcessIcon(processPath)
    if (fromCache) {
      return
    }

    void getIconDataURL(processPath)
      .then((iconUrl) => {
        if (disposed) return
        if (!iconUrl) {
          setLoadedIcon({ processPath, url: '' })
          return
        }
        const normalized = writeCachedProcessIcon(processPath, iconUrl)
        setLoadedIcon({ processPath, url: normalized })
      })
      .catch(() => {
        if (!disposed) {
          setLoadedIcon({ processPath, url: '' })
        }
      })

    return () => {
      disposed = true
    }
  }, [processPath, useMihomoIcon])

  return { processIconUrl, useMihomoIcon }
}
