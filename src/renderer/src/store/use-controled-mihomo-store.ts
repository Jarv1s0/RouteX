import { create } from 'zustand'
import {
  getControledMihomoConfig,
  patchControledMihomoConfig as patch
} from '@renderer/api/mihomo'
import { mergeDeepPlainObject } from '@renderer/utils/merge-deep-plain-object'
import { createLatestFetcher } from './store-helpers'

interface ControledMihomoState {
  controledMihomoConfig: Partial<MihomoConfig> | undefined
  fetchControledMihomoConfig: (force?: boolean) => Promise<Partial<MihomoConfig> | undefined>
  patchControledMihomoConfig: (value: Partial<MihomoConfig>) => Promise<void>
  mutateControledMihomoConfig: () => void
}

const configFetcher = createLatestFetcher<Partial<MihomoConfig>>((force = false) =>
  getControledMihomoConfig(force)
)

export const useControledMihomoStore = create<ControledMihomoState>((set, get) => ({
  controledMihomoConfig: undefined,

  fetchControledMihomoConfig: async (force = false) => {
    return await configFetcher.run(force, (config) => {
      set({ controledMihomoConfig: config })
    })
  },

  patchControledMihomoConfig: async (value: Partial<MihomoConfig>) => {
    try {
      await patch(value)
      const current = get().controledMihomoConfig
      if (current) {
        set({ controledMihomoConfig: mergeDeepPlainObject(current, value) })
      }
    } finally {
      await get().fetchControledMihomoConfig(true)
    }
  },

  mutateControledMihomoConfig: () => {
    void get().fetchControledMihomoConfig(true)
  }
}))
