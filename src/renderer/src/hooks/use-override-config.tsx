import React, { ReactNode } from 'react'
import { useOverrideStore } from '@renderer/store/use-override-store'
import { ON } from '@renderer/utils/ipc-channels'
import { useConfigSubscription } from './use-config-subscription'

interface OverrideConfigContextType {
  overrideConfig: OverrideConfig | undefined
  setOverrideConfig: (config: OverrideConfig) => Promise<boolean>
  mutateOverrideConfig: () => void
  addOverrideItem: (item: Partial<OverrideItem>) => Promise<boolean>
  updateOverrideItem: (item: OverrideItem) => Promise<boolean>
  removeOverrideItem: (id: string) => Promise<boolean>
}

export const OverrideConfigProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const fetchOverrideConfig = useOverrideStore((state) => state.fetchOverrideConfig)

  useConfigSubscription(ON.overrideConfigUpdated, fetchOverrideConfig)

  return <>{children}</>
}

export const useOverrideConfig = (): OverrideConfigContextType => {
  const overrideConfig = useOverrideStore((state) => state.overrideConfig)
  const setOverrideConfig = useOverrideStore((state) => state.setOverrideConfig)
  const mutateOverrideConfig = useOverrideStore((state) => state.mutateOverrideConfig)
  const addOverrideItem = useOverrideStore((state) => state.addOverrideItem)
  const updateOverrideItem = useOverrideStore((state) => state.updateOverrideItem)
  const removeOverrideItem = useOverrideStore((state) => state.removeOverrideItem)

  return {
    overrideConfig,
    setOverrideConfig,
    mutateOverrideConfig,
    addOverrideItem,
    updateOverrideItem,
    removeOverrideItem
  }
}
