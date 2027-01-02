import { Button, Tooltip } from '@heroui/react'
import { calcTraffic } from '@renderer/utils/calc'
import {
  mihomoVersion,
  restartCore,
  isExpectedMihomoUnavailableError,
  retainTauriMemoryBridge
} from '@renderer/api/mihomo'
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { RotateCw, Cpu } from 'lucide-react'
import { useLocation } from 'react-router-dom'
import { useAppConfigSelector } from '@renderer/hooks/use-app-config'
import { ON, onIpc } from '@renderer/utils/ipc-channels'
import { CARD_STYLES } from '@renderer/utils/card-styles'
import { navigateSidebarRoute, preloadSidebarRoute } from '@renderer/routes'
import { useI18n } from '@renderer/i18n'
import { handleKeyboardActivate } from '@renderer/utils/keyboard'
import { notifyError } from '@renderer/utils/notify'
import { hasMihomoUpdate } from '@renderer/utils/mihomo-version'
import { onMihomoCoreChanged } from '@renderer/utils/mihomo-core-events'
import { useMihomoLatestVersion } from '@renderer/hooks/use-mihomo-latest-version'

interface Props {
  iconOnly?: boolean
  compact?: boolean
  className?: string
}

const MihomoCoreCard: React.FC<Props> = (props) => {
  const core = useAppConfigSelector((appConfig) => appConfig?.core ?? 'mihomo')
  const { t } = useI18n()
  const { iconOnly, compact, className = '' } = props
  const [version, setVersion] = useState<ControllerVersion | null>(null)

  const location = useLocation()
  const match = location.pathname.includes('/mihomo')
  const handleNavigate = (): void => {
    navigateSidebarRoute('/mihomo')
  }
  const handlePreload = (): void => {
    preloadSidebarRoute('/mihomo')
  }

  const [mem, setMem] = useState(0)
  const [restarting, setRestarting] = useState(false)
  const latestVersion = useMihomoLatestVersion(core)
  const retryTimerRef = useRef<number | null>(null)
  const versionMountedRef = useRef(true)
  const versionRef = useRef<ControllerVersion | null>(version)

  useEffect(() => {
    versionRef.current = version
  }, [version])

  const clearRetryTimer = useCallback((): void => {
    if (retryTimerRef.current === null) {
      return
    }

    window.clearTimeout(retryTimerRef.current)
    retryTimerRef.current = null
  }, [])

  const refreshVersion = useCallback(async (): Promise<void> => {
    clearRetryTimer()
    try {
      const nextVersion = await mihomoVersion()
      if (versionMountedRef.current) {
        versionRef.current = nextVersion
        setVersion(nextVersion)
      }
    } catch (error) {
      if (!versionMountedRef.current) {
        return
      }

      if (isExpectedMihomoUnavailableError(error)) {
        if (retryTimerRef.current === null && !document.hidden) {
          retryTimerRef.current = window.setTimeout(() => {
            retryTimerRef.current = null
            void refreshVersion()
          }, 1200)
        }
      }
    }
  }, [clearRetryTimer])

  useEffect(() => {
    versionMountedRef.current = true
    void refreshVersion()
    return (): void => {
      versionMountedRef.current = false
      clearRetryTimer()
    }
  }, [clearRetryTimer, refreshVersion])

  const hasNewVersion = (): boolean => hasMihomoUpdate(version?.version, latestVersion, core)

  useEffect(() => {
    const offMihomoCoreChanged = onMihomoCoreChanged(() => void refreshVersion())
    const handleMemory = (info: ControllerMemory): void => setMem(info.inuse)
    const handleCoreStarted = (): void => {
      void refreshVersion()
    }
    const handleVisibilityChange = (): void => {
      if (!document.hidden && !versionRef.current) {
        void refreshVersion()
      }
    }

    const releaseMemoryBridge = iconOnly ? () => undefined : retainTauriMemoryBridge()
    const offMemory = iconOnly ? () => undefined : onIpc(ON.mihomoMemory, handleMemory)
    const offCoreStarted = onIpc(ON.coreStarted, handleCoreStarted)
    document.addEventListener('visibilitychange', handleVisibilityChange)
    return (): void => {
      offMihomoCoreChanged()
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      offMemory()
      releaseMemoryBridge()
      offCoreStarted()
    }
  }, [iconOnly, refreshVersion])

  if (iconOnly) {
    return (
      <div className={`flex justify-center`}>
        <Tooltip content={t('sidebar.core')} placement="right">
          <Button
            size="sm"
            isIconOnly
            aria-label={t('sidebar.core')}
            color={match ? 'primary' : 'default'}
            variant={match ? 'solid' : 'light'}
            onFocus={handlePreload}
            onMouseEnter={handlePreload}
            onPress={handleNavigate}
          >
            <Cpu className="text-[16px]" />
          </Button>
        </Tooltip>
      </div>
    )
  }

  return (
    <div
      role="button"
      tabIndex={0}
      className={`mihomo-core-card flex min-h-0 flex-col ${compact ? 'justify-between gap-1.5 px-3 py-2' : 'gap-1.5 p-2 px-3'} ${className} rounded-xl cursor-pointer group ${
        match ? CARD_STYLES.SIDEBAR_ACTIVE : CARD_STYLES.SIDEBAR_ITEM
      }`}
      onMouseEnter={handlePreload}
      onClick={handleNavigate}
      onKeyDown={(event) => handleKeyboardActivate(event, handleNavigate)}
    >
      <div className="flex items-center justify-between h-7">
        <div className="flex items-center gap-1.5 flex-1 transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none">
          <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center">
            <Cpu
              className={`text-[16px] transition-[transform,color] duration-150 group-hover:scale-110 ${
                match ? 'text-primary' : 'text-foreground/85 group-hover:text-primary'
              }`}
            />
          </span>
          <h3
            className={`${compact ? 'text-[13px]' : 'text-sm'} font-semibold transition-colors text-foreground group-hover:text-foreground`}
          >
            {t('sidebar.core')}
          </h3>
        </div>
        <div
          className="flex shrink-0 items-center gap-1 opacity-60 group-hover:opacity-100 transition-opacity"
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
        >
          <Button
            isIconOnly
            size="sm"
            aria-label={t('mihomo.service.restart')}
            title={t('mihomo.service.restart')}
            className={`${compact ? 'w-5 h-5' : 'w-6 h-6'} min-w-0`}
            variant="light"
            isDisabled={restarting}
            onPress={async () => {
              try {
                setRestarting(true)
                await restartCore()
                await new Promise((resolve) => setTimeout(resolve, 2000))
              } catch (e) {
                notifyError(e)
              } finally {
                setRestarting(false)
                void refreshVersion()
              }
            }}
          >
            <RotateCw
              className={`${compact ? 'text-[13px]' : 'text-[14px]'} ${restarting ? 'animate-spin' : ''}`}
            />
          </Button>
        </div>
      </div>
      <div
        className={`flex justify-between items-center ${compact ? 'text-[10px]' : 'text-[11px]'} text-foreground/75 px-0.5`}
      >
        <div className="flex items-center">
          {version?.version ?? '-'}
          {hasNewVersion() && (
            <Tooltip
              content={t('sidebar.newVersion', { version: latestVersion ?? '' })}
              placement="top"
            >
              <span
                tabIndex={0}
                role="img"
                aria-label={t('sidebar.newVersion', { version: latestVersion ?? '' })}
                onClick={(e) => e.stopPropagation()}
                onKeyDown={(e) => e.stopPropagation()}
                className="inline-block ml-1.5 w-2 h-2 rounded-full animate-pulse align-middle bg-success focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              />
            </Tooltip>
          )}
        </div>
        <span>{calcTraffic(mem)}</span>
      </div>
    </div>
  )
}

export default MihomoCoreCard
