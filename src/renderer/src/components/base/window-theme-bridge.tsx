import React, { useEffect } from 'react'
import { useTheme } from 'next-themes'
import { useAppConfig } from '@renderer/hooks/use-app-config'
import { applyReduceTransparencyClass, applyTheme } from '@renderer/utils/theme-ipc'
import { DEFAULT_CUSTOM_THEME } from '../../../../shared/defaults/app'

export const WindowThemeBridge: React.FC = () => {
  const { appConfig } = useAppConfig()
  const { setTheme } = useTheme()

  useEffect(() => {
    if (!appConfig) {
      return
    }

    setTheme(appConfig.appTheme || 'system')
    applyReduceTransparencyClass(appConfig.reduceTransparency)
  }, [appConfig, setTheme])

  useEffect(() => {
    if (!appConfig) {
      return
    }

    void applyTheme(appConfig.customTheme || DEFAULT_CUSTOM_THEME)
  }, [appConfig])

  return null
}
