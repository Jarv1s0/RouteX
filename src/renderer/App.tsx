import { notifyError } from '@renderer/utils/notify'
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useRoutes } from 'react-router-dom'
import routes, { setRouterNavigate } from '@renderer/routes'
import { useAppConfigActions, useAppConfigShallowSelector } from '@renderer/hooks/use-app-config'
import { platform } from '@renderer/utils/init'
import { useConnectionsStore } from '@renderer/store/use-connections-store'
import { useTrafficStore } from '@renderer/store/use-traffic-store'
import { checkUpdate, mainWindowReady, UPDATE_CHECK_RESULT_EVENT } from '@renderer/api/app'
import { translate } from '@renderer/i18n'
import { ON, onIpc } from '@renderer/utils/ipc-channels'
import { DEFAULT_SIDER_WIDTH } from '@shared/defaults/app'
import { startTauriMihomoEventBridge } from '@renderer/api/mihomo'
import { ensureTauriTrafficRecorder } from '@renderer/utils/tauri-traffic-stats'
import { releaseLogsListeners, retainLogsListeners } from '@renderer/store/use-logs-store'
import { scheduleIdleTask } from '@renderer/utils/idle-task'
import AppSidebar from '@renderer/components/layout/AppSidebar'
import GlobalConfirmModals from '@renderer/components/base/GlobalConfirmModals'
import { GlobalDialogModal } from '@renderer/components/base/global-dialog-modal'
import { WindowThemeBridge } from '@renderer/components/base/window-theme-bridge'

import ErrorBoundary from '@renderer/components/base/error-boundary'

const SIDER_WIDTH_CSS_VAR = '--sider-width'
type ConnectionListenerMode = 'off' | 'summary' | 'full'

const App: React.FC = () => {
  const { patchAppConfig } = useAppConfigActions()
  const { hasAppConfig, siderWidth, updateChannel, collapseSidebar } = useAppConfigShallowSelector(
    (appConfig) => ({
      hasAppConfig: Boolean(appConfig),
      siderWidth: appConfig?.siderWidth ?? DEFAULT_SIDER_WIDTH,
      updateChannel: appConfig?.updateChannel ?? 'stable',
      collapseSidebar: appConfig?.collapseSidebar ?? false
    })
  )

  const narrowWidth = platform === 'darwin' ? 70 : 60
  const initialSiderWidth = collapseSidebar
    ? narrowWidth
    : Math.min(siderWidth, DEFAULT_SIDER_WIDTH)

  const [siderWidthValue, setSiderWidthValue] = useState(initialSiderWidth)
  const siderWidthValueRef = useRef(siderWidthValue)
  const [resizing, setResizing] = useState(false)
  const resizingRef = useRef(resizing)

  const layoutRef = useRef<HTMLDivElement>(null)
  const resizeFrameRef = useRef<number | null>(null)
  const pendingWidthRef = useRef(initialSiderWidth)

  const routerNavigate = useNavigate()
  const location = useLocation()
  const page = useRoutes(routes)
  const connectionListenerModeRef = useRef<ConnectionListenerMode>('off')
  const trafficListenerActiveRef = useRef(false)
  const mainWindowReadySentRef = useRef(false)
  const lastUpdateCheckAtRef = useRef(0)
  const [latest, setLatest] = useState<AppVersion | undefined>()

  useLayoutEffect(() => {
    setRouterNavigate(routerNavigate, location.pathname)
  }, [routerNavigate, location.pathname])

  useEffect(() => {
    let cancelled = false
    const MIN_CHECK_INTERVAL = 1000 * 60 * 10
    lastUpdateCheckAtRef.current = 0

    const runUpdateCheck = async (force = false): Promise<void> => {
      const now = Date.now()
      if (!force && now - lastUpdateCheckAtRef.current < MIN_CHECK_INTERVAL) {
        return
      }

      lastUpdateCheckAtRef.current = now

      try {
        const nextLatest = await checkUpdate(force)
        if (!cancelled) {
          setLatest(nextLatest)
        }
      } catch {
        if (!cancelled) {
          setLatest(undefined)
        }
      }
    }

    const cancelInitialCheck = scheduleIdleTask(() => {
      if (!document.hidden) {
        void runUpdateCheck(true)
      }
    }, 15000)

    const handleVisibilityChange = () => {
      if (!document.hidden) {
        void runUpdateCheck()
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    const checkInterval = window.setInterval(() => {
      if (!document.hidden) {
        void runUpdateCheck()
      }
    }, MIN_CHECK_INTERVAL)

    return () => {
      cancelled = true
      cancelInitialCheck()
      window.clearInterval(checkInterval)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [updateChannel])

  useEffect(() => {
    const handleUpdateCheckResult = (event: Event): void => {
      const latestVersion = (event as CustomEvent<AppVersion | undefined>).detail
      setLatest(latestVersion)
    }

    window.addEventListener(UPDATE_CHECK_RESULT_EVENT, handleUpdateCheckResult)
    return () => {
      window.removeEventListener(UPDATE_CHECK_RESULT_EVENT, handleUpdateCheckResult)
    }
  }, [])

  const [previousSiderSettings, setPreviousSiderSettings] = useState({
    collapseSidebar,
    narrowWidth,
    siderWidth
  })
  if (
    previousSiderSettings.collapseSidebar !== collapseSidebar ||
    previousSiderSettings.narrowWidth !== narrowWidth ||
    previousSiderSettings.siderWidth !== siderWidth
  ) {
    setPreviousSiderSettings({ collapseSidebar, narrowWidth, siderWidth })
    const nextWidth = collapseSidebar ? narrowWidth : Math.min(siderWidth, DEFAULT_SIDER_WIDTH)
    setSiderWidthValue(nextWidth)
  }

  useEffect(() => {
    retainLogsListeners()
    startTauriMihomoEventBridge()
    ensureTauriTrafficRecorder()
    const unsubscribeTrayError = onIpc(
      ON.trayProfileSwitchError,
      (payload?: { error?: string }) => {
        notifyError(payload?.error || translate('resources.traySwitchFailed'), {
          title: translate('resources.traySwitchFailed')
        })
      }
    )
    const unsubscribeWebdavBackupError = onIpc(
      ON.webdavAutoBackupFailed,
      (payload?: { error?: string }) => {
        notifyError(payload?.error || translate('settings.webdav.autoBackupFailedTitle'), {
          title: translate('settings.webdav.autoBackupFailedTitle')
        })
      }
    )

    return () => {
      unsubscribeTrayError()
      unsubscribeWebdavBackupError()
      releaseLogsListeners()
    }
  }, [])

  useEffect(() => {
    siderWidthValueRef.current = siderWidthValue
    resizingRef.current = resizing
  }, [siderWidthValue, resizing])

  useEffect(() => {
    pendingWidthRef.current = siderWidthValue
    layoutRef.current?.style.setProperty(SIDER_WIDTH_CSS_VAR, `${siderWidthValue}px`)
    document.documentElement.style.setProperty(SIDER_WIDTH_CSS_VAR, `${siderWidthValue}px`)
  }, [siderWidthValue])

  useEffect(() => {
    if (!hasAppConfig || mainWindowReadySentRef.current) {
      return
    }

    let frameId = window.requestAnimationFrame(() => {
      frameId = window.requestAnimationFrame(() => {
        if (mainWindowReadySentRef.current) {
          return
        }
        mainWindowReadySentRef.current = true
        void mainWindowReady()
      })
    })

    return () => {
      window.cancelAnimationFrame(frameId)
    }
  }, [hasAppConfig])

  const syncStoreListeners = useCallback(() => {
    const pathname = location.pathname
    const nextConnectionMode =
      pathname.includes('/connections') || pathname.includes('/map')
        ? 'full'
        : pathname.includes('/stats')
          ? 'summary'
          : 'off'
    const needsTraffic = pathname.includes('/stats')

    if (connectionListenerModeRef.current !== nextConnectionMode) {
      if (connectionListenerModeRef.current !== 'off') {
        useConnectionsStore.getState().cleanupListeners({ clearSnapshot: false })
      }

      if (nextConnectionMode !== 'off') {
        useConnectionsStore
          .getState()
          .initializeListeners({ summaryOnly: nextConnectionMode === 'summary' })
      }

      connectionListenerModeRef.current = nextConnectionMode
    }

    if (needsTraffic && !trafficListenerActiveRef.current) {
      useTrafficStore.getState().initializeListeners()
      trafficListenerActiveRef.current = true
    } else if (!needsTraffic && trafficListenerActiveRef.current) {
      useTrafficStore.getState().cleanupListeners()
      trafficListenerActiveRef.current = false
    }
  }, [location.pathname])

  const onResizeEnd = useCallback((): void => {
    if (resizingRef.current) {
      setResizing(false)
      const finalWidth = pendingWidthRef.current
      siderWidthValueRef.current = finalWidth
      setSiderWidthValue(finalWidth)
      patchAppConfig({ siderWidth: finalWidth, collapseSidebar: finalWidth === narrowWidth }).catch(
        (error) => notifyError(error)
      )
    }
  }, [narrowWidth, patchAppConfig])

  useEffect(() => {
    if (!resizing) {
      return
    }

    const handleMouseMove = (e: MouseEvent): void => {
      if (!resizingRef.current) {
        return
      }

      e.preventDefault()
      const newWidth = e.clientX <= 150 ? narrowWidth : DEFAULT_SIDER_WIDTH
      if (pendingWidthRef.current === newWidth) {
        return
      }

      pendingWidthRef.current = newWidth
      siderWidthValueRef.current = newWidth

      if (resizeFrameRef.current === null) {
        resizeFrameRef.current = window.requestAnimationFrame(() => {
          const widthPx = `${pendingWidthRef.current}px`
          layoutRef.current?.style.setProperty(SIDER_WIDTH_CSS_VAR, widthPx)
          document.documentElement.style.setProperty(SIDER_WIDTH_CSS_VAR, widthPx)
          resizeFrameRef.current = null
        })
      }
    }

    window.addEventListener('mousemove', handleMouseMove)
    window.addEventListener('mouseup', onResizeEnd)
    window.addEventListener('blur', onResizeEnd)

    return (): void => {
      window.removeEventListener('mousemove', handleMouseMove)
      window.removeEventListener('mouseup', onResizeEnd)
      window.removeEventListener('blur', onResizeEnd)
      if (resizeFrameRef.current !== null) {
        window.cancelAnimationFrame(resizeFrameRef.current)
        resizeFrameRef.current = null
      }
    }
  }, [narrowWidth, onResizeEnd, resizing])

  useEffect(() => {
    return (): void => {
      if (resizeFrameRef.current !== null) {
        window.cancelAnimationFrame(resizeFrameRef.current)
        resizeFrameRef.current = null
      }
      if (connectionListenerModeRef.current !== 'off') {
        useConnectionsStore.getState().cleanupListeners()
        connectionListenerModeRef.current = 'off'
      }
      if (trafficListenerActiveRef.current) {
        useTrafficStore.getState().cleanupListeners()
        trafficListenerActiveRef.current = false
      }
    }
  }, [])

  useLayoutEffect(() => {
    syncStoreListeners()
  }, [syncStoreListeners])

  return (
    <>
      <WindowThemeBridge />
      <GlobalConfirmModals />
      <GlobalDialogModal />

      <div
        ref={layoutRef}
        style={{ [SIDER_WIDTH_CSS_VAR]: `${siderWidthValue}px` } as React.CSSProperties}
        className={`flex h-screen w-full ${resizing ? 'cursor-ew-resize select-none' : ''}`}
      >
        <AppSidebar
          width={siderWidthValue}
          narrowWidth={narrowWidth}
          isResizing={resizing}
          latest={latest}
        />

        <div
          onMouseDown={() => {
            setResizing(true)
          }}
          style={{
            position: 'fixed',
            zIndex: 50,
            left: `calc(var(${SIDER_WIDTH_CSS_VAR}) - 2px)`,
            width: '5px',
            height: '100vh',
            cursor: 'ew-resize'
          }}
          className={`transition-colors duration-200 hover:bg-primary/50 ${resizing ? 'bg-primary' : ''}`}
        />

        <div className="main relative z-0 min-w-0 flex-1 h-full overflow-hidden">
          <ErrorBoundary>
            <div key={location.pathname} className="animate-page-enter h-full w-full">
              {page}
            </div>
          </ErrorBoundary>
        </div>
      </div>
    </>
  )
}

export default App
