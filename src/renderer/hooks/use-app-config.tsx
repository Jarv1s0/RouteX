import React, { ReactNode } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { useAppStore } from '@renderer/store/use-app-store'
import { ON, onIpc } from '@renderer/utils/ipc-channels'

// Backward compatibility interface
interface AppConfigContextType {
  appConfig: AppConfig | undefined
  mutateAppConfig: () => void
  patchAppConfig: (value: Partial<AppConfig>) => Promise<void>
}

interface AppConfigActions {
  mutateAppConfig: () => void
  patchAppConfig: (value: Partial<AppConfig>) => Promise<void>
}

// Provider responsible for initialization
export const AppConfigProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const initialized = useAppStore((state) => Boolean(state.appConfig))
  const fetchAppConfig = useAppStore((state) => state.fetchAppConfig)

  React.useEffect(() => {
    if (!initialized) {
      void fetchAppConfig()
    }

    const handler = (): void => {
      void fetchAppConfig()
    }

    return onIpc(ON.appConfigUpdated, handler)
  }, [initialized, fetchAppConfig])

  return <>{children}</>
}

export function useAppConfigSelector<T>(selector: (appConfig: AppConfig | undefined) => T): T {
  return useAppStore((state) => selector(state.appConfig))
}

export function useAppConfigShallowSelector<T>(
  selector: (appConfig: AppConfig | undefined) => T
): T {
  return useAppStore(useShallow((state) => selector(state.appConfig)))
}

export function useAppConfigActions(): AppConfigActions {
  const mutateAppConfig = useAppStore((state) => state.mutateAppConfig)
  const patchAppConfig = useAppStore((state) => state.patchAppConfig)
  return { mutateAppConfig, patchAppConfig }
}

// Hook wrapper
export const useAppConfig = (): AppConfigContextType => {
  const appConfig = useAppStore((state) => state.appConfig)
  const mutateAppConfig = useAppStore((state) => state.mutateAppConfig)
  const patchAppConfig = useAppStore((state) => state.patchAppConfig)

  return {
    appConfig,
    mutateAppConfig,
    patchAppConfig
  }
}
