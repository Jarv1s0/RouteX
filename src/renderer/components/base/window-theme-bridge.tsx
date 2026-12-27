import React, { useEffect, useLayoutEffect } from 'react'
import { useTheme } from 'next-themes'
import { useAppConfig } from '@renderer/hooks/use-app-config'
import { setNativeTheme } from '@renderer/api/app'
import { applyReduceTransparencyClass, applyTheme } from '@renderer/api/theme'
import { platform } from '@renderer/utils/init'
import { DEFAULT_CUSTOM_THEME } from '@shared/defaults/app'

interface WindowThemeBridgeProps {
  syncNativeTheme?: boolean
}

/**
 * 同步应用主题、自定义样式表与减弱透明类名到当前窗口，主窗口可开启原生窗口主题同步。
 */
export const WindowThemeBridge: React.FC<WindowThemeBridgeProps> = ({
  syncNativeTheme = false
}) => {
  const { appConfig } = useAppConfig()
  const { setTheme } = useTheme()
  const hasAppConfig = Boolean(appConfig)
  const appTheme = appConfig?.appTheme || 'system'
  const customTheme = appConfig?.customTheme || DEFAULT_CUSTOM_THEME
  const reduceTransparency = appConfig?.reduceTransparency ?? false

  useLayoutEffect(() => {
    document.documentElement.dataset.platform = platform
  }, [])

  useEffect(() => {
    if (!hasAppConfig) {
      return
    }
    if (syncNativeTheme) {
      void setNativeTheme(appTheme)
    }
    setTheme(appTheme)
  }, [appTheme, hasAppConfig, setTheme, syncNativeTheme])

  useEffect(() => {
    if (!hasAppConfig) {
      return
    }
    void applyTheme(customTheme)
  }, [customTheme, hasAppConfig])

  useEffect(() => {
    if (!hasAppConfig) {
      return
    }
    applyReduceTransparencyClass(reduceTransparency)
  }, [hasAppConfig, reduceTransparency])

  return null
}
