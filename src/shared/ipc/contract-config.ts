import type { ConfigChange } from './contract-types'

export interface ConfigIpcInvokeContract {
  applyConfig: { args: [change: ConfigChange]; result: { controller?: string; secret?: string } }
  addChainItem: { args: [item: Partial<ChainItem>]; result: ChainItem }
  addOverrideItem: { args: [item: Partial<OverrideItem>]; result: void }
  addProfileItem: { args: [item: Partial<ProfileItem>]; result: void }
  addQuickRule: { args: [profileId: string, rule: QuickRuleInput]; result: QuickRule }
  canRollbackOverride: { args: [id: string, ext: 'js' | 'yaml']; result: boolean }
  changeCurrentProfile: { args: [id: string]; result: void }
  checkAutoRun: { args: []; result: boolean }
  convertMrsRuleset: { args: [path: string, behavior: string]; result: string }
  disableAutoRun: { args: []; result: void }
  enableAutoRun: { args: []; result: void }
  getAllChains: { args: []; result: ChainItem[] }
  getAppConfig: { args: [force?: boolean]; result: Partial<AppConfig> }
  getControledMihomoConfig: { args: [force?: boolean]; result: Partial<MihomoConfig> }
  getFileStr: { args: [id: string]; result: string }
  getOverride: { args: [id: string, ext: 'js' | 'yaml' | 'log']; result: string }
  getOverrideConfig: { args: [force?: boolean]; result: OverrideConfig }
  getProfileConfig: { args: [force?: boolean]; result: ProfileConfig }
  getProfileMergeReport: { args: []; result: ProfileMergeReport }
  getProfileStr: { args: [id: string]; result: string }
  getQuickRules: { args: [profileId: string]; result: QuickRuleProfileConfig }
  patchAppConfig: { args: [patch: Partial<AppConfig>]; result: void }
  patchControledMihomoConfig: { args: [patch: Partial<MihomoConfig>]; result: void }
  removeChainItem: { args: [id: string]; result: void }
  removeOverrideItem: { args: [id: string]; result: void }
  removeProfileItem: { args: [id: string]; result: void }
  removeQuickRule: { args: [profileId: string, ruleId: string]; result: void }
  reorderQuickRules: { args: [profileId: string, ruleIds: string[]]; result: void }
  rollbackOverride: { args: [id: string, ext: 'js' | 'yaml']; result: void }
  setActiveProfiles: { args: [ids: string[], current?: string]; result: void }
  setAllQuickRulesEnabled: { args: [profileId: string, enabled: boolean]; result: number }
  setFileStr: { args: [id: string, str: string]; result: void }
  setOverride: { args: [id: string, ext: 'js' | 'yaml', str: string]; result: void }
  setOverrideConfig: { args: [config: OverrideConfig]; result: void }
  setProfileConfig: { args: [config: ProfileConfig]; result: void }
  setProfileMergeTargets: { args: [id: string, targets: string[]]; result: void }
  setProfileStr: { args: [id: string, str: string]; result: void }
  updateChainItem: { args: [item: ChainItem]; result: void }
  updateOverrideItem: { args: [item: OverrideItem]; result: void }
  updateProfileItem: { args: [item: ProfileItem]; result: void }
  updateQuickRule: {
    args: [profileId: string, ruleId: string, patch: Partial<QuickRule>]
    result: void
  }
}
