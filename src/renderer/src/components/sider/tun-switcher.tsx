import { useControledMihomoConfig } from '@renderer/hooks/use-controled-mihomo-config'
import { Network } from 'lucide-react'
import { applyConfigChange } from '@renderer/utils/core-restart'
import React from 'react'
import { platform } from '@renderer/utils/init'
import { SEND, sendIpc } from '@renderer/utils/ipc-channels'
import { navigateSidebarRoute, preloadSidebarRoute } from '@renderer/routes'
import { notifyError } from '@renderer/utils/notify'
import { checkElevateTask } from '@renderer/api/service'
import { useI18n } from '@renderer/i18n'
import SidebarStatusCapsule from './sidebar-status-capsule'

async function showToastError(title: string, description: string): Promise<void> {
  const { toast } = await import('sonner')
  toast.error(title, { description })
}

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
  const { controledMihomoConfig } = useControledMihomoConfig()
  const { tun } = controledMihomoConfig || {}
  const { enable } = tun || {}
  const handlePreload = (): void => {
    preloadSidebarRoute('/tun')
  }

  const onChange = async (enable: boolean): Promise<void> => {
    try {
      if (enable && platform === 'win32' && !import.meta.env.DEV) {
        const hasElevateTask = await checkElevateTask()
        if (!hasElevateTask) {
          await showToastError(t('tun.startFailed'), t('tray.enableTunFirst'))
          return
        }
      }

      const patch = enable ? { tun: { enable }, dns: { enable: true } } : { tun: { enable } }
      await applyConfigChange({ core: patch, restart: true })
      sendIpc(SEND.updateFloatingWindow)
      sendIpc(SEND.updateTrayMenu)
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error)

      if (enable && isLikelyPermissionError(errorMessage)) {
        await showToastError(t('tun.startFailed'), t('tun.permissionDenied'))
      } else if (enable && errorMessage.includes('现有虚拟网卡状态')) {
        await showToastError(t('tun.startFailed'), t('tun.staleState'))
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
