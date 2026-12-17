import { useAppConfig } from '@renderer/hooks/use-app-config'
import { useControledMihomoConfig } from '@renderer/hooks/use-controled-mihomo-config'
import { Network } from 'lucide-react'
import React from 'react'
import { navigateSidebarRoute, preloadSidebarRoute } from '@renderer/routes'
import { toggleTunMode, TunPermissionError } from '@renderer/utils/core-toggles'
import { notifyError } from '@renderer/utils/notify'
import { useI18n } from '@renderer/i18n'
import SidebarStatusCapsule from './sidebar-status-capsule'

function isLikelyPermissionError(message: string): boolean {
  const normalized = message.toLowerCase()
  return (
    (normalized.includes('permission') ||
      normalized.includes('privilege') ||
      normalized.includes('operation not permitted') ||
      normalized.includes('access is denied')) &&
    !message.includes('现有虚拟网卡状态')
  )
}

const TunSwitcher: React.FC = () => {
  const { t } = useI18n()
  const { appConfig } = useAppConfig()
  const { corePermissionMode = 'elevated' } = appConfig || {}
  const { controledMihomoConfig } = useControledMihomoConfig()
  const { tun } = controledMihomoConfig || {}
  const { enable } = tun || {}
  const handlePreload = (): void => {
    preloadSidebarRoute('/tun')
  }

  const onChange = async (enable: boolean): Promise<void> => {
    try {
      await toggleTunMode({
        enable,
        corePermissionMode,
        permissionErrorMessage: t('tray.enableTunFirst')
      })
    } catch (error) {
      if (error instanceof TunPermissionError) {
        notifyError(error.message, { title: t('tun.startFailed'), description: error.message })
        return
      }
      const errorMessage = error instanceof Error ? error.message : String(error)

      if (enable && isLikelyPermissionError(errorMessage)) {
        const description = t('tun.permissionDenied')
        notifyError(description, { title: t('tun.startFailed'), description })
      } else if (enable && errorMessage.includes('现有虚拟网卡状态')) {
        const description = t('tun.staleState')
        notifyError(description, { title: t('tun.startFailed'), description })
      } else if (enable) {
        notifyError(error, { title: t('tun.startFailed') })
      } else {
        notifyError(error, { title: t('tun.stopFailed') })
      }

      console.error('Failed to toggle TUN:', error)
    }
  }

  const isSelected = enable ?? false

  return (
    <SidebarStatusCapsule
      icon={Network}
      label="TUN"
      isSelected={isSelected}
      onNavigate={() => navigateSidebarRoute('/tun')}
      onPreload={handlePreload}
      onValueChange={onChange}
    />
  )
}

export default TunSwitcher
