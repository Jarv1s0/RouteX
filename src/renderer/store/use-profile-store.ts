import { create } from 'zustand'
import {
  getProfileConfig,
  setProfileConfig as setConfig,
  addProfileItem as addItem,
  removeProfileItem as removeItem,
  updateProfileItem as updateItem,
  changeCurrentProfile as changeCurrent,
  setActiveProfiles as activateProfiles
} from '@renderer/api/profile'
import { SEND, sendIpc } from '@renderer/utils/ipc-channels'
import { translate } from '@renderer/i18n'
import { createLatestFetcher } from './store-helpers'
import { runConfigMutation } from './config-mutation'

interface ProfileState {
  profileConfig: ProfileConfig | undefined
  fetchProfileConfig: (force?: boolean) => Promise<ProfileConfig | undefined>
  mutateProfileConfig: () => void
  setProfileConfig: (config: ProfileConfig) => Promise<boolean>
  addProfileItem: (item: Partial<ProfileItem>) => Promise<boolean>
  updateProfileItem: (item: ProfileItem) => Promise<boolean>
  removeProfileItem: (id: string) => Promise<boolean>
  changeCurrentProfile: (id: string) => Promise<boolean>
  setActiveProfiles: (ids: string[], current?: string) => Promise<boolean>
}

const profileFetcher = createLatestFetcher<ProfileConfig>((force = false) =>
  getProfileConfig(force)
)

export const useProfileStore = create<ProfileState>((set, get) => {
  const syncProfileConfig = (): void => {
    void get().fetchProfileConfig(true)
    sendIpc(SEND.updateTrayMenu)
  }

  const runMutation = (action: () => Promise<void>, errorKey: Parameters<typeof translate>[0]) =>
    runConfigMutation(action, {
      errorTitle: translate(errorKey),
      onAfter: syncProfileConfig
    })

  return {
    profileConfig: undefined,

    fetchProfileConfig: async (force = false) => {
      return await profileFetcher.run(force, (config) => {
        set({ profileConfig: config })
      })
    },

    mutateProfileConfig: syncProfileConfig,

    setProfileConfig: (config) =>
      runMutation(() => setConfig(config), 'profiles.saveConfigFailed'),

    addProfileItem: (item) => runMutation(() => addItem(item), 'profiles.addFailed'),

    removeProfileItem: (id) => runMutation(() => removeItem(id), 'profiles.deleteFailed'),

    updateProfileItem: (item) => runMutation(() => updateItem(item), 'profiles.updateFailed'),

    changeCurrentProfile: (id) => runMutation(() => changeCurrent(id), 'profiles.changeFailed'),

    setActiveProfiles: (ids, current) =>
      runMutation(() => activateProfiles(ids, current), 'profiles.updateActiveFailed')
  }
})
