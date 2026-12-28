import { C, invokeTyped } from '@renderer/utils/ipc-core'

export const GLOBAL_QUICK_RULES_PROFILE_ID = '__global__'

export async function getQuickRules(profileId: string): Promise<QuickRuleProfileConfig> {
  return invokeTyped(C.getQuickRules, profileId)
}

export async function addQuickRule(profileId: string, rule: QuickRuleInput): Promise<QuickRule> {
  return invokeTyped(C.addQuickRule, profileId, rule)
}

export async function updateQuickRule(
  profileId: string,
  ruleId: string,
  patch: Partial<QuickRule>
): Promise<void> {
  return invokeTyped(C.updateQuickRule, profileId, ruleId, patch)
}

export async function removeQuickRule(profileId: string, ruleId: string): Promise<void> {
  return invokeTyped(C.removeQuickRule, profileId, ruleId)
}

export async function reorderQuickRules(profileId: string, ruleIds: string[]): Promise<void> {
  return invokeTyped(C.reorderQuickRules, profileId, ruleIds)
}

export async function setAllQuickRulesEnabled(
  profileId: string,
  enabled: boolean
): Promise<number> {
  return invokeTyped(C.setAllQuickRulesEnabled, profileId, enabled)
}
