import { useAppConfig } from '@renderer/hooks/use-app-config'
import { useControledMihomoConfig } from '@renderer/hooks/use-controled-mihomo-config'
import { navigateSidebarRoute, preloadSidebarRoute } from '@renderer/routes'
import { Globe } from 'lucide-react'
import React from 'react'
import { useI18n } from '@renderer/i18n'
import { toggleSysProxyWithRollback } from '@renderer/utils/core-toggles'
import { notifyError } from '@renderer/utils/notify'
import SidebarStatusCapsule from './sidebar-status-capsule'

const SysproxySwitcher: React.FC = () => {
  const { t } = useI18n()
  const { appConfig, patchAppConfig } = useAppConfig()
  const { sysProxy, onlyActiveDevice = false } = appConfig || {}
  const { enable, mode } = sysProxy || {}
  const { controledMihomoConfig } = useControledMihomoConfig()
  const { 'mixed-port': mixedPort } = controledMihomoConfig || {}

  const disabled = mixedPort == 0
  const handlePreload = (): void => {
    preloadSidebarRoute('/sysproxy')
  }
  const onChange = async (enable: boolean): Promise<void> => {
    if (mode == 'manual' && disabled) return
    try {
      await toggleSysProxyWithRollback({ enable, onlyActiveDevice, patchAppConfig })
    } catch (e) {
      notifyError(e)
    }
  }

  const isSelected = Boolean(!(mode != 'auto' && disabled) && enable)

  return (
    <SidebarStatusCapsule
      icon={Globe}
      label={t('sidebar.sysProxy')}
      isSelected={isSelected}
      isDisabled={mode == 'manual' && disabled}
      onNavigate={() => navigateSidebarRoute('/sysproxy')}
      onPreload={handlePreload}
      onValueChange={onChange}
    />
  )
}

export default SysproxySwitcher
