import React, { useState, useEffect, useCallback } from 'react'
import { Card, CardBody, Input, Button, Chip } from '@heroui/react'
import { CircleCheck, Copy, Search, Shield } from 'lucide-react'
import { testRuleMatch } from '@renderer/api/tools'
import { CARD_STYLES } from '@renderer/utils/card-styles'
import { useCopyFeedback } from '@renderer/hooks/use-copy-feedback'
import { useI18n } from '@renderer/i18n'
import { extractHostname } from '@renderer/utils/url'

const RULE_HISTORY_STORAGE_KEY = 'routex:tools:ruleHistory'
const MAX_HISTORY_COUNT = 5

function loadRuleHistory(): string[] {
  try {
    const raw = localStorage.getItem(RULE_HISTORY_STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item === 'string') : []
  } catch {
    return []
  }
}

interface RuleTestPanelProps {
  externalQuery?: { domain: string; trigger: number } | null
}

export const RuleTestPanel: React.FC<RuleTestPanelProps> = ({ externalQuery }) => {
  const { t } = useI18n()
  const [ruleQuery, setRuleQuery] = useState('')
  const [ruleResult, setRuleResult] = useState<{
    rule: string
    rulePayload: string
    proxy: string
  } | null>(null)
  const [ruleLoading, setRuleLoading] = useState(false)
  const [ruleError, setRuleError] = useState<string | null>(null)
  const [history, setHistory] = useState<string[]>(loadRuleHistory)
  const { copiedKey: copiedField, copy } = useCopyFeedback<'rule' | 'proxy'>({ timeoutMs: 1200 })

  const recordHistory = useCallback((domain: string) => {
    setHistory((prev) => {
      const next = [domain, ...prev.filter((d) => d !== domain)].slice(0, MAX_HISTORY_COUNT)
      try {
        localStorage.setItem(RULE_HISTORY_STORAGE_KEY, JSON.stringify(next))
      } catch {
        // ignore storage errors
      }
      return next
    })
  }, [])

  const runRuleTest = useCallback(
    async (rawInput: string): Promise<void> => {
      const target = rawInput.trim()
      const domain = extractHostname(target)
      if (!target || !domain) return
      setRuleQuery(target)
      setRuleLoading(true)
      setRuleError(null)
      setRuleResult(null)
      try {
        const result = await testRuleMatch(target)
        if (result && result.rule) {
          setRuleResult(result)
          recordHistory(domain)
        } else {
          setRuleError(t('tools.noRuleResult'))
        }
      } catch (e) {
        setRuleError(e instanceof Error ? e.message : String(e))
      } finally {
        setRuleLoading(false)
      }
    },
    [recordHistory, t]
  )

  useEffect(() => {
    if (!externalQuery?.domain) return
    void runRuleTest(externalQuery.domain)
  }, [externalQuery, runRuleTest])

  const handleCopy = (text: string, field: 'rule' | 'proxy'): Promise<boolean> => copy(text, field)

  const fullRuleText = ruleResult
    ? `${ruleResult.rule}${ruleResult.rulePayload ? `,${ruleResult.rulePayload}` : ''}`
    : ''

  return (
    <Card className={`${CARD_STYLES.BASE} ${CARD_STYLES.INACTIVE} h-full`}>
      <CardBody className="p-3 flex flex-col gap-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <Shield className="h-4 w-4 shrink-0 text-foreground/55" />
          <span className="text-sm font-semibold text-foreground shrink-0">
            {t('tools.ruleTest')}
          </span>
          <span className="text-foreground/45 text-xs truncate">{t('tools.ruleTestHelp')}</span>
        </div>

        <Input
          size="sm"
          placeholder={t('tools.domainPlaceholder')}
          value={ruleQuery}
          onValueChange={setRuleQuery}
          onKeyDown={(e) => e.key === 'Enter' && void runRuleTest(ruleQuery)}
          className="w-full"
          classNames={CARD_STYLES.GLASS_INPUT}
          endContent={
            <Button
              size="sm"
              variant="light"
              isLoading={ruleLoading}
              onPress={() => void runRuleTest(ruleQuery)}
              isIconOnly
              aria-label={t('common.search')}
              title={t('common.search')}
              className="h-6 w-6 min-w-6 text-foreground/60 hover:text-primary"
            >
              <Search className="h-3.5 w-3.5" />
            </Button>
          }
        />

        {history.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {history.map((domain) => (
              <button
                key={domain}
                type="button"
                onClick={() => void runRuleTest(domain)}
                className="inline-flex items-center h-5 px-2.5 rounded-full bg-default-100/80 text-[11px] text-foreground/70 cursor-pointer hover:bg-default-200/70 hover:text-foreground dark:bg-white/[0.06] dark:hover:bg-white/[0.12] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                {domain}
              </button>
            ))}
          </div>
        )}

        {ruleError && <div className="text-danger text-sm select-text">{ruleError}</div>}

        {ruleResult && (
          <div className="rounded-xl border border-default-200/55 bg-default-100/45 p-2.5 dark:border-white/[0.06] dark:bg-white/[0.03] space-y-2 animate-fade-in-up">
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <span className="text-foreground/55 text-[11px] font-medium">
                  {t('tools.matchedRule')}
                </span>
                <Button
                  size="sm"
                  isIconOnly
                  variant="light"
                  color={copiedField === 'rule' ? 'success' : 'default'}
                  className="h-5 w-5 min-w-5 text-foreground/55 hover:text-foreground"
                  onPress={() => void handleCopy(fullRuleText, 'rule')}
                  aria-label={t('common.copy')}
                  title={t('common.copy')}
                >
                  {copiedField === 'rule' ? (
                    <CircleCheck className="h-3 w-3" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                </Button>
              </div>
              <div className="font-mono text-[13px] text-foreground break-all select-all">
                {fullRuleText}
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-default-200/45 pt-2 dark:border-white/[0.06]">
              <span className="text-foreground/55 text-[11px] font-medium">
                {t('tools.outboundProxy')}
              </span>
              <div className="flex items-center gap-1.5">
                <Chip size="sm" variant="flat" color="primary" className="h-5 text-[11px]">
                  {ruleResult.proxy}
                </Chip>
                <Button
                  size="sm"
                  isIconOnly
                  variant="light"
                  color={copiedField === 'proxy' ? 'success' : 'default'}
                  className="h-5 w-5 min-w-5 text-foreground/55 hover:text-foreground"
                  onPress={() => void handleCopy(ruleResult.proxy, 'proxy')}
                  aria-label={t('common.copy')}
                  title={t('common.copy')}
                >
                  {copiedField === 'proxy' ? (
                    <CircleCheck className="h-3 w-3" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                </Button>
              </div>
            </div>
          </div>
        )}
      </CardBody>
    </Card>
  )
}
