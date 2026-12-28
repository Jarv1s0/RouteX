export type ProxyColor = 'danger' | 'success' | 'secondary' | 'primary' | 'warning' | 'default'

export const NEUTRAL_CHIP_CLASSNAME =
  'border border-default-300/75 bg-default-200/70 text-foreground/85 dark:border-white/[0.085] dark:bg-white/[0.065] dark:text-foreground/90'

export function getProxyColor(proxy: string): ProxyColor {
  if (proxy === 'REJECT') return 'danger'
  if (proxy === 'DIRECT') return 'default'
  return 'secondary'
}

const RULE_TARGET_BADGE_BASE = 'inline-flex items-center gap-1 rounded-md px-2 py-0.5'

/** Return semantic soft badge styles for rule targets (DIRECT=blue, REJECT=red, Proxy=purple). */
export function getRuleTargetBadgeClass(target?: string): string {
  const normalized = (target || '').trim().toUpperCase()
  if (normalized === 'DIRECT') {
    return `${RULE_TARGET_BADGE_BASE} bg-primary/[0.08] dark:bg-primary/[0.14] text-primary/90 dark:text-primary-400`
  }
  if (normalized === 'REJECT' || normalized === 'REJECT-DROP') {
    return `${RULE_TARGET_BADGE_BASE} bg-danger/[0.08] dark:bg-danger/[0.14] text-danger/90 dark:text-danger-400`
  }
  return `${RULE_TARGET_BADGE_BASE} bg-secondary/[0.09] dark:bg-secondary/[0.16] text-secondary dark:text-secondary-400`
}

/** Return subtle stepped-down semantic tint for resolved final nodes in rules list. */
export function getRuleFinalNodeBadgeClass(nodeName?: string): string {
  const normalized = (nodeName || '').trim().toUpperCase()
  if (normalized === 'DIRECT') {
    return `${RULE_TARGET_BADGE_BASE} bg-primary/[0.045] dark:bg-primary/[0.08] text-foreground/75 dark:text-foreground/80`
  }
  if (normalized === 'REJECT' || normalized === 'REJECT-DROP') {
    return `${RULE_TARGET_BADGE_BASE} bg-danger/[0.045] dark:bg-danger/[0.08] text-foreground/75 dark:text-foreground/80`
  }
  return `${RULE_TARGET_BADGE_BASE} bg-secondary/[0.045] dark:bg-secondary/[0.09] text-foreground/75 dark:text-foreground/80`
}

export function getProxyChipClassName(proxy: string): string {
  return getProxyColor(proxy) === 'default' ? NEUTRAL_CHIP_CLASSNAME : ''
}
