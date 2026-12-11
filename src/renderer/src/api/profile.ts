import { C, invokeTyped } from '@renderer/utils/ipc-core'

export async function getProfileConfig(force = false): Promise<ProfileConfig> {
  return invokeTyped(C.getProfileConfig, force)
}

export async function getProfileMergeReport(): Promise<ProfileMergeReport> {
  return invokeTyped(C.getProfileMergeReport)
}

export async function setProfileMergeTargets(id: string, targets: string[]): Promise<void> {
  return invokeTyped(C.setProfileMergeTargets, id, targets)
}

export async function setProfileConfig(config: ProfileConfig): Promise<void> {
  return invokeTyped(C.setProfileConfig, config)
}

export async function getCurrentProfileItem(): Promise<ProfileItem> {
  return invokeTyped(C.getCurrentProfileItem)
}

export async function getProfileItem(id: string | undefined): Promise<ProfileItem> {
  return invokeTyped(C.getProfileItem, id)
}

export async function changeCurrentProfile(id: string): Promise<void> {
  return invokeTyped(C.changeCurrentProfile, id)
}

export async function setActiveProfiles(ids: string[], current?: string): Promise<void> {
  return invokeTyped(C.setActiveProfiles, ids, current)
}

export async function addProfileItem(item: Partial<ProfileItem>): Promise<void> {
  return invokeTyped(C.addProfileItem, item)
}

export async function removeProfileItem(id: string): Promise<void> {
  return invokeTyped(C.removeProfileItem, id)
}

export async function updateProfileItem(item: ProfileItem): Promise<void> {
  return invokeTyped(C.updateProfileItem, item)
}

export async function getProfileStr(id: string): Promise<string> {
  return invokeTyped(C.getProfileStr, id)
}

export async function setProfileStr(id: string, str: string): Promise<void> {
  return invokeTyped(C.setProfileStr, id, str)
}

export async function getRawProfileStr(): Promise<string> {
  return invokeTyped(C.getRawProfileStr)
}

export async function getCurrentProfileStr(): Promise<string> {
  return invokeTyped(C.getCurrentProfileStr)
}

export async function getGistUrl(): Promise<string> {
  return invokeTyped(C.getGistUrl)
}
