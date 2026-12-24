import React, { useState, useEffect, useCallback, useRef } from 'react'
import { Card, CardBody, Button, Skeleton, Input, Chip } from '@heroui/react'
import {
  CircleCheck,
  Copy,
  Eye,
  EyeOff,
  MapPin,
  RefreshCw,
  Search,
  X
} from 'lucide-react'
import {
  fetchIpInfo as fetchIpInfoIpc,
  fetchIpInfoQuery,
  type IpInfoResult
} from '@renderer/api/tools'
import { CARD_STYLES } from '@renderer/utils/card-styles'
import { useCopyFeedback } from '@renderer/hooks/use-copy-feedback'
import { useI18n } from '@renderer/i18n'

const SHOW_IP_STORAGE_KEY = 'routex:tools:showIp'

const IpInfoMetaItem: React.FC<{
  label: string
  value: string
  title?: string
  tabularNums?: boolean
}> = ({ label, value, title, tabularNums = false }) => (
  <div className="min-w-0">
    <div className="text-[11px] font-medium text-foreground/45">{label}</div>
    <div
      className={`${tabularNums ? 'tabular-nums' : ''} mt-0.5 truncate text-[13px] font-medium text-foreground select-text`}
      title={title || value}
    >
      {value}
    </div>
  </div>
)

function formatIpLocation(info: IpInfoState, fallback: string): string {
  const seen = new Set<string>()
  const parts: string[] = []
  for (const raw of [info.country, info.region, info.city]) {
    const trimmed = raw.trim()
    if (!trimmed) continue
    const key = trimmed.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    parts.push(trimmed)
  }
  return parts.join(' · ') || fallback
}

interface IpInfoState {
  ip: string
  query: string | null
  country: string
  countryCode: string
  region: string
  city: string
  isp: string
  org: string
  as: string
  timezone: string
  lat: number
  lon: number
}

function mapIpInfoResult(data: IpInfoResult): IpInfoState {
  return {
    ip: data.resolvedIp || data.query || '',
    query: data.query || null,
    country: data.country || '',
    countryCode: data.countryCode || '',
    region: data.regionName || '',
    city: data.city || '',
    isp: data.isp || '',
    org: data.org || '',
    as: data.as || '',
    timezone: data.timezone || '',
    lat: data.lat || 0,
    lon: data.lon || 0
  }
}

interface IpInfoPanelProps {
  externalQuery?: { query: string; trigger: number } | null
}

export const IpInfoPanel: React.FC<IpInfoPanelProps> = ({ externalQuery }) => {
  const { t } = useI18n()
  const [showIp, setShowIp] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SHOW_IP_STORAGE_KEY) === 'true'
    } catch {
      return false
    }
  })
  const [queryInput, setQueryInput] = useState('')
  const [activeQuery, setActiveQuery] = useState<string | null>(null)
  const [ipInfo, setIpInfo] = useState<IpInfoState | null>(null)
  const queryIdRef = useRef(0)
  const [ipLoading, setIpLoading] = useState(true)
  const [ipError, setIpError] = useState<string | null>(null)
  const { isCopied, copy } = useCopyFeedback<'all' | 'ip'>({ timeoutMs: 1200 })
  const ipInfoCopied = isCopied('all')
  const ipOnlyCopied = isCopied('ip')

  const toggleShowIp = useCallback(() => {
    setShowIp((prev) => {
      const next = !prev
      try {
        localStorage.setItem(SHOW_IP_STORAGE_KEY, String(next))
      } catch {
        // ignore storage errors
      }
      return next
    })
  }, [])

  const loadIpInfo = useCallback(
    async (options?: { query?: string | null; force?: boolean }) => {
      const targetQuery = options?.query !== undefined ? options.query : activeQuery
      const force = options?.force ?? false
      const queryId = ++queryIdRef.current
      setIpLoading(true)
      setIpError(null)
      try {
        const data = targetQuery ? await fetchIpInfoQuery(targetQuery) : await fetchIpInfoIpc(force)
        if (queryId !== queryIdRef.current) return
        if (data.status === 'success') {
          setIpInfo(mapIpInfoResult(data))
        } else {
          setIpError(data.message || t('tools.fetchFailed'))
        }
      } catch {
        if (queryId !== queryIdRef.current) return
        setIpError(t('tools.networkError'))
      } finally {
        if (queryId === queryIdRef.current) setIpLoading(false)
      }
    },
    [activeQuery, t]
  )

  const handleSearch = useCallback(
    async (customQuery?: string) => {
      const trimmed = (customQuery ?? queryInput).trim()
      if (!trimmed) {
        setActiveQuery(null)
        await loadIpInfo({ query: null, force: true })
        return
      }
      queryIdRef.current += 1
      setActiveQuery(trimmed)
      setIpInfo(null)
      setIpError(null)
      await loadIpInfo({ query: trimmed, force: true })
    },
    [loadIpInfo, queryInput]
  )

  const handleResetToCurrentIp = useCallback(async () => {
    queryIdRef.current += 1
    setQueryInput('')
    setActiveQuery(null)
    setIpInfo(null)
    setIpError(null)
    await loadIpInfo({ query: null, force: true })
  }, [loadIpInfo])

  const copyIpInfo = useCallback(async () => {
    if (!ipInfo) return
    const info = `${t('tools.publicIp')}: ${ipInfo.ip}
${t('tools.location')}: ${ipInfo.country} ${ipInfo.city}, ${ipInfo.region}
${t('tools.timezone')}: ${ipInfo.timezone}
ISP: ${ipInfo.isp}
ASN: ${ipInfo.as}`
    await copy(info, 'all')
  }, [copy, ipInfo, t])

  const copyIpOnly = useCallback(async () => {
    if (!ipInfo?.ip) return
    await copy(ipInfo.ip, 'ip')
  }, [copy, ipInfo])

  const loadIpInfoRef = useRef(loadIpInfo)
  loadIpInfoRef.current = loadIpInfo

  useEffect(() => {
    void loadIpInfoRef.current({ query: null, force: false })
  }, [])

  useEffect(() => {
    if (!externalQuery?.query) return
    setQueryInput(externalQuery.query)
    setActiveQuery(externalQuery.query)
    setIpInfo(null)
    setIpError(null)
    void loadIpInfoRef.current({ query: externalQuery.query, force: true })
  }, [externalQuery])

  const ipLocationText = ipInfo ? formatIpLocation(ipInfo, t('common.unknown')) : t('common.unknown')
  const ipFullLocationTitle = ipInfo
    ? [ipInfo.country, ipInfo.region, ipInfo.city].filter(Boolean).join(' · ') ||
      t('common.unknown')
    : t('common.unknown')
  const ipAsnText = ipInfo?.as || t('common.unknown')
  const ipIspText = ipInfo?.isp || t('common.unknown')
  const ipTimezoneText = ipInfo?.timezone || t('common.unknown')

  const isIpVisible = showIp || Boolean(activeQuery && ipInfo?.query === activeQuery)

  return (
    <Card className={`${CARD_STYLES.BASE} ${CARD_STYLES.INACTIVE}`}>
      <CardBody className="p-3 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <MapPin className="h-4 w-4 shrink-0 text-foreground/55" />
            <span className="text-sm font-semibold text-foreground">{t('tools.ipInfo')}</span>
            {activeQuery && (
              <Chip
                size="sm"
                variant="flat"
                color="primary"
                onClose={() => void handleResetToCurrentIp()}
                className="h-5 text-[11px]"
              >
                {activeQuery}
              </Chip>
            )}
          </div>

          <div className="flex items-center gap-1 flex-1 justify-end min-w-[260px]">
            <Input
              size="sm"
              placeholder={t('tools.ipQueryPlaceholder')}
              value={queryInput}
              onValueChange={setQueryInput}
              onKeyDown={(e) => e.key === 'Enter' && void handleSearch()}
              className="w-full max-w-[340px]"
              classNames={CARD_STYLES.GLASS_INPUT}
              endContent={
                <div className="flex items-center gap-1">
                  {queryInput && (
                    <button
                      type="button"
                      onClick={() => void handleResetToCurrentIp()}
                      className="text-foreground/45 hover:text-foreground transition-colors"
                      aria-label={t('tools.resetToCurrentIp')}
                      title={t('tools.resetToCurrentIp')}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleSearch()}
                    disabled={ipLoading}
                    className="text-foreground/55 hover:text-primary transition-colors disabled:opacity-40"
                    aria-label={t('common.search')}
                    title={t('common.search')}
                  >
                    <Search className="h-3.5 w-3.5" />
                  </button>
                </div>
              }
            />
            <Button
              size="sm"
              isIconOnly
              variant="light"
              className="h-7 w-7 min-w-7 text-foreground/65 hover:text-foreground"
              onPress={toggleShowIp}
              aria-label={showIp ? t('tools.hideIp') : t('tools.showIp')}
              title={showIp ? t('tools.hideIp') : t('tools.showIp')}
            >
              {showIp ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </Button>
            <Button
              size="sm"
              isIconOnly
              variant={ipInfoCopied ? 'flat' : 'light'}
              color={ipInfoCopied ? 'success' : 'default'}
              className="h-7 w-7 min-w-7 text-foreground/65 hover:text-foreground"
              onPress={() => void copyIpInfo()}
              aria-label={ipInfoCopied ? t('common.copied') : t('tools.copyFullIpInfo')}
              title={ipInfoCopied ? t('common.copied') : t('tools.copyFullIpInfo')}
              isDisabled={!ipInfo}
            >
              {ipInfoCopied ? (
                <CircleCheck className="h-4 w-4" />
              ) : (
                <Copy className="h-4 w-4" />
              )}
            </Button>
            <Button
              size="sm"
              isIconOnly
              variant="light"
              className="h-7 w-7 min-w-7 text-foreground/65 hover:text-foreground"
              isLoading={ipLoading}
              onPress={() => void loadIpInfo({ force: true })}
              aria-label={t('common.refresh')}
              title={t('common.refresh')}
            >
              <RefreshCw className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {ipLoading && !ipInfo ? (
          <Skeleton className="h-14 rounded-lg" />
        ) : ipError ? (
          <div className="text-danger text-sm px-0.5">{ipError}</div>
        ) : ipInfo ? (
          <div className="grid gap-x-6 gap-y-3 md:grid-cols-[minmax(180px,220px)_minmax(0,1fr)] md:items-center">
            <div className="min-w-0">
              <button
                type="button"
                onClick={() => void copyIpOnly()}
                className="group inline-flex max-w-full items-center gap-1.5 rounded-lg py-1 text-left transition-colors hover:text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                aria-label={ipOnlyCopied ? t('common.copied') : t('tools.copyIp')}
                title={
                  isIpVisible
                    ? `${ipInfo.ip} (${ipOnlyCopied ? t('common.copied') : t('tools.copyIp')})`
                    : t('tools.ipHidden')
                }
              >
                <span className="truncate text-[21px] font-semibold leading-tight tracking-tight text-foreground tabular-nums transition-colors group-hover:text-primary">
                  {isIpVisible ? ipInfo.ip : '•••.•••.•••.•••'}
                </span>
                {ipOnlyCopied ? (
                  <CircleCheck className="h-3.5 w-3.5 shrink-0 text-success" />
                ) : (
                  <Copy className="h-3.5 w-3.5 shrink-0 text-foreground/40 opacity-0 transition-opacity group-hover:opacity-100" />
                )}
              </button>
            </div>

            <div className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
              <IpInfoMetaItem
                label={t('tools.location')}
                value={ipLocationText}
                title={ipFullLocationTitle}
              />
              <IpInfoMetaItem label={t('tools.timezone')} value={ipTimezoneText} />
              <IpInfoMetaItem label="ISP" value={ipIspText} />
              <IpInfoMetaItem label="ASN" value={ipAsnText} tabularNums />
            </div>
          </div>
        ) : null}
      </CardBody>
    </Card>
  )
}
