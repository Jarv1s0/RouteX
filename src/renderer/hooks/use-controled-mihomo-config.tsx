import React, { ReactNode } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { useControledMihomoStore } from '@renderer/store/use-controled-mihomo-store'
import { ON } from '@renderer/utils/ipc-channels'
import { useConfigSubscription } from './use-config-subscription'

interface ControledMihomoConfigContextType {
  controledMihomoConfig: Partial<MihomoConfig> | undefined
  mutateControledMihomoConfig: () => void
  patchControledMihomoConfig: (value: Partial<MihomoConfig>) => Promise<void>
}

interface ControledMihomoConfigActions {
  mutateControledMihomoConfig: () => void
  patchControledMihomoConfig: (value: Partial<MihomoConfig>) => Promise<void>
}

export const ControledMihomoConfigProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const fetchControledMihomoConfig = useControledMihomoStore(
    (state) => state.fetchControledMihomoConfig
  )

  useConfigSubscription(ON.controledMihomoConfigUpdated, fetchControledMihomoConfig)

  return <>{children}</>
}

export function useControledMihomoConfigSelector<T>(
  selector: (config: Partial<MihomoConfig> | undefined) => T
): T {
  return useControledMihomoStore((state) => selector(state.controledMihomoConfig))
}

export function useControledMihomoConfigShallowSelector<T>(
  selector: (config: Partial<MihomoConfig> | undefined) => T
): T {
  return useControledMihomoStore(useShallow((state) => selector(state.controledMihomoConfig)))
}

export function useControledMihomoConfigActions(): ControledMihomoConfigActions {
  const mutateControledMihomoConfig = useControledMihomoStore(
    (state) => state.mutateControledMihomoConfig
  )
  const patchControledMihomoConfig = useControledMihomoStore(
    (state) => state.patchControledMihomoConfig
  )

  return {
    mutateControledMihomoConfig,
    patchControledMihomoConfig
  }
}

export const useControledMihomoConfig = (): ControledMihomoConfigContextType => {
  const controledMihomoConfig = useControledMihomoStore((state) => state.controledMihomoConfig)
  const mutateControledMihomoConfig = useControledMihomoStore(
    (state) => state.mutateControledMihomoConfig
  )
  const patchControledMihomoConfig = useControledMihomoStore(
    (state) => state.patchControledMihomoConfig
  )

  return {
    controledMihomoConfig,
    mutateControledMihomoConfig,
    patchControledMihomoConfig
  }
}
