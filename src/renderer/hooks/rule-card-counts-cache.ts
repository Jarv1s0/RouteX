export interface CachedRuleCardCounts {
  providerCount: number
  ruleCount: number
  providerSignature?: string
}

const RULE_CARD_COUNT_CACHE_KEY = 'routex:rule-card-counts'

export function readCachedRuleCardCounts(): CachedRuleCardCounts | null {
  try {
    const raw = window.localStorage.getItem(RULE_CARD_COUNT_CACHE_KEY)
    if (!raw) {
      return null
    }

    const parsed = JSON.parse(raw) as Partial<CachedRuleCardCounts>
    if (
      typeof parsed.providerCount !== 'number' ||
      !Number.isFinite(parsed.providerCount) ||
      typeof parsed.ruleCount !== 'number' ||
      !Number.isFinite(parsed.ruleCount)
    ) {
      return null
    }

    return {
      providerCount: parsed.providerCount,
      ruleCount: parsed.ruleCount,
      providerSignature:
        typeof parsed.providerSignature === 'string' ? parsed.providerSignature : undefined
    }
  } catch {
    return null
  }
}

export function writeCachedRuleCardCounts(counts: CachedRuleCardCounts): void {
  try {
    window.localStorage.setItem(RULE_CARD_COUNT_CACHE_KEY, JSON.stringify(counts))
  } catch {
    // ignore storage write errors
  }
}

export function isValidRuleCardCounts(counts: CachedRuleCardCounts): boolean {
  return (
    Number.isFinite(counts.providerCount) &&
    Number.isFinite(counts.ruleCount) &&
    counts.providerCount >= 0 &&
    counts.ruleCount >= 0
  )
}

export function hasSameRuleCardCounts(
  previous: CachedRuleCardCounts | null | undefined,
  next: CachedRuleCardCounts
): boolean {
  return (
    previous?.providerCount === next.providerCount &&
    previous.ruleCount === next.ruleCount &&
    previous.providerSignature === next.providerSignature
  )
}
