import React, { useState, useCallback, useRef } from 'react'
import { Card, CardBody, Input, Button, Tabs, Tab, Chip } from '@heroui/react'
import { CircleCheck, Copy, Globe, MapPin, Search, Shield } from 'lucide-react'
import * as isIp from 'is-ip'
import { mihomoDnsQuery } from '@renderer/api/mihomo'
import { fetchBatchIpInfo } from '@renderer/api/tools'
import { CARD_STYLES } from '@renderer/utils/card-styles'
import { useCopyFeedback } from '@renderer/hooks/use-copy-feedback'
import { useI18n } from '@renderer/i18n'
import { extractHostname } from '@renderer/utils/url'

type DnsRecordType = 'A' | 'AAAA' | 'CNAME' | 'MX' | 'TXT'

interface DnsResultItem {
  value: string
  isIpAddress: boolean
  country?: string
  region?: string
}

interface DnsQueryPanelProps {
  onTestRule?: (domain: string) => void
  onInspectIp?: (ip: string) => void
}

export const DnsQueryPanel: React.FC<DnsQueryPanelProps> = ({ onTestRule, onInspectIp }) => {
  const { t, locale } = useI18n()
  const [dnsQuery, setDnsQuery] = useState('')
  const [dnsType, setDnsType] = useState<DnsRecordType>('A')
  const [dnsResult, setDnsResult] = useState<DnsResultItem[]>([])
  const [dnsLoading, setDnsLoading] = useState(false)
  const [dnsError, setDnsError] = useState<string | null>(null)
  const { copiedKey: copiedIndex, copy } = useCopyFeedback<number>({ timeoutMs: 1200 })
  const queryIdRef = useRef(0)

  const runDnsQuery = useCallback(
    async (rawInput: string, recordType: DnsRecordType): Promise<void> => {
      const domain = extractHostname(rawInput)
      if (!domain) return
      const queryId = ++queryIdRef.current
      if (domain !== rawInput.trim()) {
        setDnsQuery(domain)
      }
      setDnsLoading(true)
      setDnsError(null)
      setDnsResult([])
      try {
        const result = await mihomoDnsQuery(domain, recordType)
        if (queryId !== queryIdRef.current) return
        if (result.Answer && result.Answer.length > 0) {
          const items: DnsResultItem[] = result.Answer.map((a) => ({
            value: a.data,
            isIpAddress: isIp.isIP(a.data)
          }))

          const ipItems = items.filter((item) => item.isIpAddress)
          if (ipItems.length > 0) {
            try {
              const geoInfos = await fetchBatchIpInfo(
                ipItems.map((item) => ({ query: item.value, lang: locale }))
              )
              if (queryId !== queryIdRef.current) return
              let geoCursor = 0
              const enriched = items.map((item) => {
                if (!item.isIpAddress) return item
                const geo = geoInfos[geoCursor++]
                return {
                  ...item,
                  country: geo?.status === 'success' ? geo.country : undefined,
                  region: geo?.status === 'success' ? geo.regionName : undefined
                }
              })
              setDnsResult(enriched)
            } catch {
              if (queryId !== queryIdRef.current) return
              setDnsResult(items)
            }
          } else {
            setDnsResult(items)
          }
        } else {
          setDnsError(t('tools.noDnsResult'))
        }
      } catch (e) {
        if (queryId !== queryIdRef.current) return
        setDnsError(e instanceof Error ? e.message : String(e))
      } finally {
        if (queryId === queryIdRef.current) setDnsLoading(false)
      }
    },
    [locale, t]
  )

  const handleDnsQuery = (): void => {
    void runDnsQuery(dnsQuery, dnsType)
  }

  const handleTypeChange = (key: React.Key): void => {
    const nextType = key as DnsRecordType
    setDnsType(nextType)
    if (dnsQuery.trim()) {
      void runDnsQuery(dnsQuery, nextType)
    }
  }

  const handleCopy = (value: string, index: number): Promise<boolean> => copy(value, index)

  const normalizedDomain = extractHostname(dnsQuery)

  return (
    <Card className={`${CARD_STYLES.BASE} ${CARD_STYLES.INACTIVE} h-full`}>
      <CardBody className="p-3 flex flex-col gap-2.5">
        <div className="flex min-h-7 flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Globe className="h-4 w-4 shrink-0 text-foreground/55" />
            <span className="text-sm font-semibold text-foreground shrink-0">
              {t('tools.dnsQuery')}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <Tabs
              size="sm"
              classNames={{
                base: 'shrink-0',
                tabList:
                  'gap-0.5 rounded-lg bg-default-100/75 p-0.5 border-none shadow-none dark:bg-white/[0.05]',
                cursor: 'rounded-md bg-background shadow-xs dark:bg-white/[0.12]',
                tab: 'h-6 px-2 text-xs',
                tabContent:
                  'font-medium text-foreground/65 group-data-[selected=true]:text-foreground transition-colors'
              }}
              selectedKey={dnsType}
              onSelectionChange={handleTypeChange}
            >
              <Tab key="A" title="A" />
              <Tab key="AAAA" title="AAAA" />
              <Tab key="CNAME" title="CNAME" />
              <Tab key="MX" title="MX" />
              <Tab key="TXT" title="TXT" />
            </Tabs>
            {onTestRule && normalizedDomain && (
              <Button
                size="sm"
                variant="light"
                color="primary"
                className="h-7 px-2 text-xs shrink-0"
                startContent={<Shield className="h-3.5 w-3.5" />}
                onPress={() => onTestRule(normalizedDomain)}
              >
                {t('tools.testRuleForDomain')}
              </Button>
            )}
          </div>
        </div>

        <Input
          size="sm"
          placeholder={t('tools.dnsDomainPlaceholder')}
          value={dnsQuery}
          onValueChange={setDnsQuery}
          onKeyDown={(e) => e.key === 'Enter' && handleDnsQuery()}
          className="w-full"
          classNames={CARD_STYLES.GLASS_INPUT}
          endContent={
            <Button
              size="sm"
              variant="light"
              isLoading={dnsLoading}
              onPress={handleDnsQuery}
              isIconOnly
              aria-label={t('common.search')}
              title={t('common.search')}
              className="h-6 w-6 min-w-6 text-foreground/60 hover:text-primary"
            >
              <Search className="h-3.5 w-3.5" />
            </Button>
          }
        />

        {dnsError && <div className="text-danger text-sm select-text">{dnsError}</div>}

        {dnsResult.length > 0 && (
          <div className="space-y-1.5 animate-fade-in-up">
            {dnsResult.map((item, i) => (
              <div
                key={`${item.value}-${i}`}
                className="flex items-center justify-between gap-2 rounded-lg border border-default-200/55 bg-default-100/45 px-2.5 py-2 dark:border-white/[0.06] dark:bg-white/[0.03]"
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <Chip size="sm" variant="flat" color="primary" className="h-5 text-[11px] shrink-0">
                    {dnsType}
                  </Chip>
                  <span className="font-mono text-[13px] select-all truncate" title={item.value}>
                    {item.value}
                  </span>
                  {(item.country || item.region) && (
                    <span className="truncate text-xs text-foreground/55 shrink-0">
                      {item.country} {item.region}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {item.isIpAddress && onInspectIp && (
                    <Button
                      size="sm"
                      isIconOnly
                      variant="light"
                      className="h-6 w-6 min-w-6 text-foreground/55 hover:text-primary"
                      onPress={() => onInspectIp(item.value)}
                      aria-label={t('tools.inspectIp')}
                      title={t('tools.inspectIp')}
                    >
                      <MapPin className="h-3.5 w-3.5" />
                    </Button>
                  )}
                  <Button
                    size="sm"
                    isIconOnly
                    variant="light"
                    color={copiedIndex === i ? 'success' : 'default'}
                    className="h-6 w-6 min-w-6 text-foreground/55 hover:text-foreground"
                    onPress={() => void handleCopy(item.value, i)}
                    aria-label={t('common.copy')}
                    title={t('common.copy')}
                  >
                    {copiedIndex === i ? (
                      <CircleCheck className="h-3.5 w-3.5" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardBody>
    </Card>
  )
}
