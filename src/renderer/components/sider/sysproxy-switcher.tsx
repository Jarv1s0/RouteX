import { useAppConfigActions, useAppConfigShallowSelector } from '@renderer/hooks/use-app-config'
import { useControledMihomoConfigSelector } from '@renderer/hooks/use-controled-mihomo-config'
import { Globe } from 'lucide-react'
import React from 'react'
import { useI18n } from '@renderer/i18n'
import { toggleSysProxyWithRollback } from '@renderer/utils/core-toggles'
import { notifyError } from '@renderer/utils/notify'
import SidebarStatusCapsule from './sidebar-status-capsule'

const SysproxySwitcher: React.FC = () => {
  const { t } = useI18n()
  const { patchAppConfig } = useAppConfigActions()
  const { enable, mode, onlyActiveDevice } = useAppConfigShallowSelector((appConfig) => ({
    enable: appConfig?.sysProxy?.enable,
    mode: appConfig?.sysProxy?.mode,
    onlyActiveDevice: appConfig?.onlyActiveDevice ?? false
  }))
  const mixedPort = useControledMihomoConfigSelector((config) => config?.['mixed-port'])

  const disabled = mixedPort == 0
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
      onValueChange={onChange}
    />
  )
}

export default SysproxySwitcher
