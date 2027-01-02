import { create } from 'zustand'
import {
  getOverrideConfig,
  setOverrideConfig as setConfig,
  addOverrideItem as addItem,
  removeOverrideItem as removeItem,
  updateOverrideItem as updateItem
} from '@renderer/api/override'
import { translate } from '@renderer/i18n'
import { createLatestFetcher } from './store-helpers'
import { runConfigMutation } from './config-mutation'

interface OverrideState {
  overrideConfig: OverrideConfig | undefined
  fetchOverrideConfig: (force?: boolean) => Promise<OverrideConfig | undefined>
  mutateOverrideConfig: () => void
  setOverrideConfig: (config: OverrideConfig) => Promise<boolean>
  addOverrideItem: (item: Partial<OverrideItem>) => Promise<boolean>
  updateOverrideItem: (item: OverrideItem) => Promise<boolean>
  removeOverrideItem: (id: string) => Promise<boolean>
}

const overrideFetcher = createLatestFetcher<OverrideConfig>((force = false) =>
  getOverrideConfig(force)
)

export const useOverrideStore = create<OverrideState>((set, get) => {
  const refreshOverrideConfig = (): void => {
    void get().fetchOverrideConfig(true)
  }

  const runMutation = (action: () => Promise<void>, errorKey: Parameters<typeof translate>[0]) =>
    runConfigMutation(action, {
      errorTitle: translate(errorKey),
      onAfter: refreshOverrideConfig
    })

  return {
    overrideConfig: undefined,

    fetchOverrideConfig: async (force = false) => {
      return await overrideFetcher.run(force, (config) => {
        set({ overrideConfig: config })
      })
    },

    mutateOverrideConfig: refreshOverrideConfig,

    setOverrideConfig: (config) =>
      runMutation(() => setConfig(config), 'override.saveConfigFailed'),

    addOverrideItem: (item) => runMutation(() => addItem(item), 'override.addFailed'),

    removeOverrideItem: (id) => runMutation(() => removeItem(id), 'override.deleteFailed'),

    updateOverrideItem: (item) => runMutation(() => updateItem(item), 'override.updateFailed')
  }
})
