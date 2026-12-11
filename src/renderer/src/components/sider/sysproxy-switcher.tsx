import SidebarTrailingSwitch from './sidebar-trailing-switch'
import { useAppConfig } from '@renderer/hooks/use-app-config'
import { useControledMihomoConfig } from '@renderer/hooks/use-controled-mihomo-config'
import { triggerSysProxy } from '@renderer/utils/mihomo-ipc'
import { SEND, sendIpc } from '@renderer/utils/ipc-channels'
import { navigateSidebarRoute, preloadSidebarRoute } from '@renderer/routes'
import { Globe } from 'lucide-react'
import React from 'react'
import { useI18n } from '@renderer/i18n'
import { notifyError } from '@renderer/utils/notify'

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
      await triggerSysProxy(enable, onlyActiveDevice)
      await patchAppConfig({ sysProxy: { enable } })
      sendIpc(SEND.updateFloatingWindow)
      sendIpc(SEND.updateTrayMenu)
    } catch (e) {
      notifyError(e)
    }
  }

  const isSelected = !(mode != 'auto' && disabled) && enable

  return (
    <div
      onMouseEnter={handlePreload}
      onClick={() => navigateSidebarRoute('/sysproxy')}
      className={`flex h-8 items-center gap-1 px-2.5 rounded-full cursor-pointer transition-[background-color,color] duration-150 select-none ${
        isSelected
          ? 'bg-background dark:bg-default-100 text-primary font-medium'
          : 'text-foreground/75 hover:text-foreground font-normal'
      }`}
    >
      <Globe className="text-[14px] text-current" strokeWidth={isSelected ? 2 : 1.75} />
      <span className="text-[12px] leading-none text-current">{t('sidebar.sysProxy')}</span>
      <div onClick={(e) => e.stopPropagation()} className="ml-0.5 flex items-center">
        <SidebarTrailingSwitch
          isSelected={isSelected}
          isDisabled={mode == 'manual' && disabled}
          onValueChange={onChange}
          size="sm"
        />
      </div>
    </div>
  )
}

export default SysproxySwitcher
