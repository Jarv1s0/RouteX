import { useEffect, useState } from 'react'
import { isMihomoProcessPath } from '@renderer/utils/mihomo-process'
import { getIconDataURL } from '@renderer/api/resource'
import { readCachedProcessIcon, writeCachedProcessIcon } from '@renderer/hooks/use-resource-queue'

export function useProcessIcon(process?: string, processPath?: string) {
  const useMihomoIcon = isMihomoProcessPath(processPath) || isMihomoProcessPath(process)
  const cachedIcon =
    !useMihomoIcon && processPath ? (readCachedProcessIcon(processPath) ?? '') : ''
  const [processIconUrl, setProcessIconUrl] = useState(cachedIcon)

  useEffect(() => {
    let disposed = false

    if (!processPath || useMihomoIcon) {
      setProcessIconUrl('')
      return () => {
        disposed = true
      }
    }

    const fromCache = readCachedProcessIcon(processPath)
    if (fromCache) {
      setProcessIconUrl(fromCache)
      return () => {
        disposed = true
      }
    }

    setProcessIconUrl('')
    void getIconDataURL(processPath)
      .then((iconUrl) => {
        if (disposed) return
        if (!iconUrl) {
          setProcessIconUrl('')
          return
        }
        const normalized = writeCachedProcessIcon(processPath, iconUrl)
        setProcessIconUrl(normalized)
      })
      .catch(() => {
        if (!disposed) {
          setProcessIconUrl('')
        }
      })

    return () => {
      disposed = true
    }
  }, [processPath, useMihomoIcon])

  return { processIconUrl, useMihomoIcon }
}
