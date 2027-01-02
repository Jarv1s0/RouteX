import { useState } from 'react'
import { useAppConfigActions, useAppConfigShallowSelector } from './use-app-config'
import { useControledMihomoConfigSelector } from './use-controled-mihomo-config'
import { useGroups } from './use-groups'
import { quitApp } from '@renderer/api/app'
import {
  mihomoChangeProxy,
  mihomoCloseAllConnections,
  mihomoGroupDelay,
  patchControledMihomoConfig
} from '@renderer/api/mihomo'
import { SEND, sendIpc } from '@renderer/utils/ipc-channels'
import {
  closeFloatingWindow,
  showFloatingWindow,
  triggerMainWindow
} from '@renderer/api/window'
import { useI18n } from '@renderer/i18n'
import { toggleSysProxyWithRollback, toggleTunMode } from '@renderer/utils/core-toggles'
import { notifyError } from '@renderer/utils/notify'
import { applyOutboundModeChange } from '@renderer/utils/outbound-mode'

export function useTrayActions() {
  const { t } = useI18n()
  const { mutate } = useGroups()
  const { patchAppConfig } = useAppConfigActions()
  const { autoCloseConnection, onlyActiveDevice, showFloating, corePermissionMode } =
    useAppConfigShallowSelector((appConfig) => ({
      autoCloseConnection: appConfig?.autoCloseConnection ?? true,
      onlyActiveDevice: appConfig?.onlyActiveDevice ?? false,
      showFloating: appConfig?.showFloatingWindow ?? false,
      corePermissionMode: appConfig?.corePermissionMode ?? 'elevated'
    }))
  const mode = useControledMihomoConfigSelector((config) => config?.mode)

  const [testingGroup, setTestingGroup] = useState<string | null>(null)
  const [busyAction, setBusyAction] = useState<string | null>(null)

  const withBusyAction = async (action: string, job: () => Promise<void>): Promise<void> => {
    if (busyAction) {
      return
    }

    setBusyAction(action)
    try {
      await job()
    } catch (error) {
      notifyError(error)
    } finally {
      setBusyAction(null)
    }
  }

  const handleClose = (): void => {
    sendIpc(SEND.customTrayClose)
  }

  const handleRefresh = (): void => {
    mutate()
  }

  const handleShowMainWindow = async (): Promise<void> => {
    await withBusyAction('main-window', async () => {
      await triggerMainWindow()
      handleClose()
    })
  }

  const handleToggleFloating = async (): Promise<void> => {
    const nextVisible = !showFloating

    await withBusyAction('floating-window', async () => {
      if (nextVisible) {
        await showFloatingWindow()
      } else {
        await closeFloatingWindow()
      }
      await patchAppConfig({ showFloatingWindow: nextVisible })
    })
  }

  const handleToggleSysProxy = async (enable: boolean): Promise<void> => {
    await withBusyAction('sysproxy', async () => {
      await toggleSysProxyWithRollback({ enable, onlyActiveDevice, patchAppConfig })
    })
  }

  const handleToggleTun = async (enable: boolean): Promise<void> => {
    await withBusyAction('tun', async () => {
      await toggleTunMode({
        enable,
        corePermissionMode,
        permissionErrorMessage: t('tray.enableTunFirst')
      })
    })
  }

  const handleChangeMode = async (nextMode: OutboundMode): Promise<void> => {
    if (!mode || mode === nextMode) {
      return
    }

    await withBusyAction(`mode-${nextMode}`, async () => {
      await applyOutboundModeChange({
        currentMode: mode,
        nextMode,
        autoCloseConnection,
        persistMode: async (mode) => {
          await patchControledMihomoConfig({ mode })
          return true
        }
      })
      mutate()
    })
  }

  const handleQuitApp = async (): Promise<void> => {
    await withBusyAction('quit-app', async () => {
      handleClose()
      await quitApp()
    })
  }

  const handleTestDelay = async (groupName: string, testUrl?: string): Promise<void> => {
    setTestingGroup(groupName)
    try {
      await mihomoGroupDelay(groupName, testUrl)
      mutate()
    } catch (error) {
      notifyError(error)
    } finally {
      setTestingGroup(null)
    }
  }

  const handleSelectProxy = async (groupName: string, proxyName: string): Promise<void> => {
    try {
      await mihomoChangeProxy(groupName, proxyName)
      if (autoCloseConnection) {
        await mihomoCloseAllConnections()
      }
      mutate()
    } catch (error) {
      notifyError(error)
    }
  }

  return {
    busyAction,
    testingGroup,
    showFloating,
    handleClose,
    handleRefresh,
    handleShowMainWindow,
    handleToggleFloating,
    handleToggleSysProxy,
    handleToggleTun,
    handleChangeMode,
    handleQuitApp,
    handleTestDelay,
    handleSelectProxy
  }
}
