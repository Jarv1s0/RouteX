import React, { ReactNode } from 'react'
import { useControledMihomoStore } from '@renderer/store/use-controled-mihomo-store'
import { ON } from '@renderer/utils/ipc-channels'
import { useConfigSubscription } from './use-config-subscription'

interface ControledMihomoConfigContextType {
  controledMihomoConfig: Partial<MihomoConfig> | undefined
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
