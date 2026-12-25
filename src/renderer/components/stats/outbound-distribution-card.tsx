import React, { useMemo, useState } from 'react'
import { Card, CardBody, Tab, Tabs } from '@heroui/react'
import { Waypoints } from 'lucide-react'
import { calcTraffic } from '@renderer/utils/calc'
import { CARD_STYLES } from '@renderer/utils/card-styles'
import { normalizeNodeName } from '@renderer/utils/flags'
import { useI18n } from '@renderer/i18n'

const OUTBOUND_LIMIT = 6

const PROXY_BAR_GRADIENT = 'linear-gradient(90deg, #2563eb 0%, #60a5fa 100%)'
const DIRECT_BAR_GRADIENT = 'linear-gradient(90deg, #0891b2 0%, #22d3ee 100%)'
const REJECT_BAR_GRADIENT = 'linear-gradient(90deg, rgba(100, 116, 139, 0.72) 0%, rgba(148, 163, 184, 0.85) 100%)'

type OutboundScope = 'all' | 'proxy'

export interface OutboundDistributionCardProps {
  outboundStats: Map<string, { hits: number; upload: number; download: number }>
}

function isDirectOutbound(name: string): boolean {
  return name.trim().toUpperCase() === 'DIRECT'
}

function isRejectOutbound(name: string): boolean {
  const upper = name.trim().toUpperCase()
  return upper === 'REJECT' || upper === 'REJECT-DROP'
}

function formatSharePercent(value: number, total: number): string {
  if (total <= 0 || value <= 0) return '0%'
  const ratio = (value / total) * 100
  if (ratio < 1) return '<1%'
  if (ratio > 99 && value < total) return '>99%'
  return `${Math.round(ratio)}%`
}

function getOutboundBarStyle(name: string, index: number): { background: string; opacity: number } {
  if (isDirectOutbound(name)) {
    return { background: DIRECT_BAR_GRADIENT, opacity: index < 3 ? 0.92 : 0.65 }
  }
  if (isRejectOutbound(name)) {
    return { background: REJECT_BAR_GRADIENT, opacity: 0.75 }
  }
  return { background: PROXY_BAR_GRADIENT, opacity: index < 3 ? 0.92 : 0.6 }
}

const OutboundDistributionCard: React.FC<OutboundDistributionCardProps> = ({ outboundStats }) => {
  const { t } = useI18n()
  const [scope, setScope] = useState<OutboundScope>('all')

  const { items, totalTraffic } = useMemo(() => {
    const entries = Array.from(outboundStats.entries())
      .map(([name, stat]) => ({
        name,
        hits: stat.hits,
        upload: stat.upload,
        download: stat.download,
        traffic: stat.upload + stat.download
      }))
      .filter((item) => (scope === 'proxy' ? !isDirectOutbound(item.name) && !isRejectOutbound(item.name) : true))
      .sort((a, b) => b.traffic - a.traffic || b.hits - a.hits)

    const sum = entries.reduce((acc, item) => acc + item.traffic, 0)
    return {
      items: entries.slice(0, OUTBOUND_LIMIT),
      totalTraffic: sum
    }
  }, [outboundStats, scope])

  return (
    <Card className={`${CARD_STYLES.BASE} ${CARD_STYLES.INACTIVE} h-full`}>
      <CardBody className="flex h-full flex-col gap-2.5 overflow-hidden p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <Waypoints className="h-4 w-4 shrink-0 text-foreground/55" />
            <span className="truncate text-sm font-semibold text-foreground">
              {t('stats.outbound')}
            </span>
          </div>
          <Tabs
            size="sm"
            classNames={CARD_STYLES.GLASS_TABS}
            selectedKey={scope}
            onSelectionChange={(key) => setScope(key as OutboundScope)}
          >
            <Tab key="all" title={t('stats.allOutbounds')} />
            <Tab key="proxy" title={t('stats.proxyOnly')} />
          </Tabs>
        </div>

        <div className="flex-1 min-h-0 space-y-1.5 overflow-y-auto -mx-2">
          {items.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-2.5 py-6 text-foreground/70">
              <div className="flex h-14 w-14 items-center justify-center rounded-full border border-default-200/50 bg-default-100/70 dark:border-white/[0.075] dark:bg-white/[0.055]">
                <Waypoints className="text-2xl text-foreground/55" />
              </div>
              <div className="text-sm font-medium text-foreground/75">{t('common.noData')}</div>
            </div>
          ) : (
            items.map((item, index) => {
              const maxTraffic = items[0]?.traffic || 0
              const percentage =
                maxTraffic > 0 ? Math.max(Math.sqrt(item.traffic / maxTraffic) * 100, 6) : 6
              const direct = isDirectOutbound(item.name)
              const reject = isRejectOutbound(item.name)
              const normalized = direct || reject ? { label: item.name, flag: '' } : normalizeNodeName(item.name)
              const displayLabel = direct ? t('stats.directRoute') : normalized.label || item.name
              const barStyle = getOutboundBarStyle(item.name, index)

              return (
                <div
                  key={item.name}
                  className="group flex items-center gap-2.5 rounded-xl px-2 py-1.5 transition-colors hover:bg-default-100/40 dark:hover:bg-white/[0.03]"
                  title={`${item.name} · ↑ ${calcTraffic(item.upload)}  ↓ ${calcTraffic(item.download)} · ${item.hits}${t('stats.hitsSuffix')}`}
                >
                  <span
                    className={`w-4 shrink-0 text-right font-mono text-xs tabular-nums ${
                      index < 3
                        ? 'font-semibold text-foreground/75'
                        : 'font-medium text-foreground/45'
                    }`}
                  >
                    {index + 1}
                  </span>

                  <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5 text-[13px]">
                        {normalized.flag ? (
                          <span className="shrink-0 text-xs leading-none">{normalized.flag}</span>
                        ) : (
                          <span
                            className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                              direct
                                ? 'bg-cyan-500 dark:bg-[#38c6d9]'
                                : reject
                                  ? 'bg-default-400'
                                  : 'bg-blue-500 dark:bg-blue-400'
                            }`}
                          />
                        )}
                        <span className="truncate font-medium text-foreground">{displayLabel}</span>
                      </div>

                      <div className="flex shrink-0 items-center gap-2 whitespace-nowrap tabular-nums">
                        <span className="font-mono text-[11px] font-medium text-foreground/55">
                          {formatSharePercent(item.traffic, totalTraffic)}
                        </span>
                        <span
                          aria-hidden="true"
                          className="h-3 w-px shrink-0 bg-default-300/60 dark:bg-white/[0.08]"
                        />
                        <span className="min-w-[4.75rem] text-right font-mono text-[13px] font-semibold text-foreground">
                          {calcTraffic(item.traffic)}
                        </span>
                      </div>
                    </div>

                    <div className="h-[3px] w-full overflow-hidden rounded-full bg-default-200/45 dark:bg-white/[0.05]">
                      <div
                        className="h-full rounded-full transition-all duration-500 ease-out"
                        style={{
                          width: `${percentage}%`,
                          background: barStyle.background,
                          opacity: barStyle.opacity
                        }}
                      />
                    </div>
                  </div>
                </div>
              )
            })
          )}
        </div>
      </CardBody>
    </Card>
  )
}

export default OutboundDistributionCard
