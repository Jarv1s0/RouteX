import React, { ReactNode } from 'react'
import { useProfileStore } from '@renderer/store/use-profile-store'
import { ON } from '@renderer/utils/ipc-channels'
import { useConfigSubscription } from './use-config-subscription'

interface ProfileConfigContextType {
  profileConfig: ProfileConfig | undefined
  setProfileConfig: (config: ProfileConfig) => Promise<boolean>
  mutateProfileConfig: () => void
  addProfileItem: (item: Partial<ProfileItem>) => Promise<boolean>
  updateProfileItem: (item: ProfileItem) => Promise<boolean>
  removeProfileItem: (id: string) => Promise<boolean>
  changeCurrentProfile: (id: string) => Promise<boolean>
  setActiveProfiles: (ids: string[], current?: string) => Promise<boolean>
}

export const ProfileConfigProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const fetchProfileConfig = useProfileStore((state) => state.fetchProfileConfig)

  useConfigSubscription(ON.profileConfigUpdated, fetchProfileConfig)

  return <>{children}</>
}

export const useProfileConfig = (): ProfileConfigContextType => {
  const profileConfig = useProfileStore((state) => state.profileConfig)
  const setProfileConfig = useProfileStore((state) => state.setProfileConfig)
  const mutateProfileConfig = useProfileStore((state) => state.mutateProfileConfig)
  const addProfileItem = useProfileStore((state) => state.addProfileItem)
  const updateProfileItem = useProfileStore((state) => state.updateProfileItem)
  const removeProfileItem = useProfileStore((state) => state.removeProfileItem)
  const changeCurrentProfile = useProfileStore((state) => state.changeCurrentProfile)
  const setActiveProfiles = useProfileStore((state) => state.setActiveProfiles)

  return {
    profileConfig,
    setProfileConfig,
    mutateProfileConfig,
    addProfileItem,
    updateProfileItem,
    removeProfileItem,
    changeCurrentProfile,
    setActiveProfiles
  }
}
