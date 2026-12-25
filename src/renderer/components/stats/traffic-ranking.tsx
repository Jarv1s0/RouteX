import React, { useMemo, useState } from 'react'
import { Card, CardBody, Tabs, Tab } from '@heroui/react'
import { ChartBar, ChartColumn, Layers } from 'lucide-react'
import { calcTraffic } from '@renderer/utils/calc'
import { CARD_STYLES } from '@renderer/utils/card-styles'
import TrafficOverview from './traffic-overview'
import { useI18n } from '@renderer/i18n'

interface TrafficRankingProps {
  session: { upload: number; download: number }
  today: { upload: number; download: number }
  week: { upload: number; download: number }
  month: { upload: number; download: number }
  route: { proxy: number; direct: number }
  ruleStats: Map<string, { hits: number; upload: number; download: number }>
  ruleHitDetails: Map<
    string,
    Array<{
      id: string
      time: string
      host: string
      process: string
      proxy: string
      upload: number
      download: number
    }>
  >
  onSelectRule: (rule: string) => void
}

const RANKING_LIMIT = 6

const RANKING_BAR_GRADIENT = 'linear-gradient(90deg, #2563eb 0%, #60a5fa 100%)'

export function splitRuleLabel(name: string): { prefix?: string; label: string } {
  const commaIdx = name.indexOf(',')
  if (commaIdx <= 0 || commaIdx >= name.length - 1) {
    return { label: name }
  }
  return {
    prefix: name.slice(0, commaIdx),
    label: name.slice(commaIdx + 1)
  }
}

export interface TrafficSummaryCardProps {
  session: { upload: number; download: number }
  today: { upload: number; download: number }
  week: { upload: number; download: number }
  month: { upload: number; download: number }
  route: { proxy: number; direct: number }
}

export const TrafficSummaryCard: React.FC<TrafficSummaryCardProps> = ({
  session,
  today,
  week,
  month,
  route
}) => {
  const { t } = useI18n()

  return (
    <Card className={`${CARD_STYLES.BASE} ${CARD_STYLES.INACTIVE} h-full`}>
      <CardBody className="flex h-full flex-col gap-2.5 p-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-foreground/55" />
            <span className="text-sm font-semibold text-foreground">{t('stats.summary')}</span>
          </div>
        </div>

        <div className="flex-1 flex flex-col items-stretch justify-start">
          <TrafficOverview
            sessionUpload={session.upload}
            sessionDownload={session.download}
            todayUpload={today.upload}
            todayDownload={today.download}
            sessionProxy={route.proxy}
            sessionDirect={route.direct}
            weekUpload={week.upload}
            weekDownload={week.download}
            monthUpload={month.upload}
            monthDownload={month.download}
          />
        </div>
      </CardBody>
    </Card>
  )
}

export type TrafficRankingCardProps = Pick<
  TrafficRankingProps,
  'ruleStats' | 'ruleHitDetails' | 'onSelectRule'
>

export const TrafficRankingCard: React.FC<TrafficRankingCardProps> = ({
  ruleStats,
  ruleHitDetails,
  onSelectRule
}) => {
  const { t } = useI18n()
  const [rankingTab, setRankingTab] = useState<'rule' | 'process' | 'host'>('rule')

  // Ranking Logic
  // 规则效率排行
  const ruleRanking = useMemo(() => {
    const entries = Array.from(ruleStats.entries())
    const totalHits = entries.reduce((sum, [, stat]) => sum + stat.hits, 0)
    const totalTrafficVal = entries.reduce((sum, [, stat]) => sum + stat.upload + stat.download, 0)

    return entries
      .map(([rule, stat]) => {
        const details = ruleHitDetails.get(rule) || []
        const lastProxy = details.length > 0 ? details[0].proxy : ''

        return {
          name: rule,
          hits: stat.hits,
          traffic: stat.upload + stat.download,
          hitPercent: totalHits > 0 ? Math.round((stat.hits / totalHits) * 100) : 0,
          trafficPercent:
            totalTrafficVal > 0
              ? Math.round(((stat.upload + stat.download) / totalTrafficVal) * 100)
              : 0,
          proxy: lastProxy
        }
      })
      .sort((a, b) => b.traffic - a.traffic || b.hits - a.hits)
      .slice(0, RANKING_LIMIT)
  }, [ruleStats, ruleHitDetails])

  // 进程排行
  const processRanking = useMemo(() => {
    const processMap = new Map<string, { upload: number; download: number }>()

    ruleHitDetails.forEach((details) => {
      details.forEach((detail) => {
        const processName = detail.process || '-'
        const existing = processMap.get(processName) || { upload: 0, download: 0 }
        existing.upload += detail.upload
        existing.download += detail.download
        processMap.set(processName, existing)
      })
    })

    return Array.from(processMap.entries())
      .map(([name, stat]) => ({
        name,
        traffic: stat.upload + stat.download
      }))
      .sort((a, b) => b.traffic - a.traffic)
      .slice(0, RANKING_LIMIT)
  }, [ruleHitDetails])

  // 主机排行
  const hostRanking = useMemo(() => {
    const hostMap = new Map<string, { upload: number; download: number }>()

    ruleHitDetails.forEach((details) => {
      details.forEach((detail) => {
        const host = detail.host || '-'
        const shortHost = host.length > 20 ? host.split('.').slice(-2).join('.') : host
        const existing = hostMap.get(shortHost) || { upload: 0, download: 0 }
        existing.upload += detail.upload
        existing.download += detail.download
        hostMap.set(shortHost, existing)
      })
    })

    return Array.from(hostMap.entries())
      .map(([name, stat]) => ({
        name,
        traffic: stat.upload + stat.download
      }))
      .sort((a, b) => b.traffic - a.traffic)
      .slice(0, RANKING_LIMIT)
  }, [ruleHitDetails])

  const currentRanking: Array<{ name: string; traffic: number; hits?: number }> = useMemo(() => {
    switch (rankingTab) {
      case 'process':
        return processRanking
      case 'host':
        return hostRanking
      case 'rule':
      default:
        return ruleRanking
    }
  }, [rankingTab, ruleRanking, processRanking, hostRanking])

  return (
    <Card className={`${CARD_STYLES.BASE} ${CARD_STYLES.INACTIVE} h-full`}>
      <CardBody className="flex h-full flex-col gap-2.5 overflow-hidden p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <ChartBar className="h-4 w-4 shrink-0 text-foreground/55" />
            <span className="truncate text-sm font-semibold text-foreground">
              {t('stats.ranking')}
            </span>
          </div>
          <Tabs
            size="sm"
            classNames={CARD_STYLES.GLASS_TABS}
            selectedKey={rankingTab}
            onSelectionChange={(key) => setRankingTab(key as 'rule' | 'process' | 'host')}
          >
            <Tab key="rule" title={t('stats.rule')} />
            <Tab key="process" title={t('stats.process')} />
            <Tab key="host" title={t('stats.host')} />
          </Tabs>
        </div>

        <div className="flex-1 min-h-0 space-y-1.5 overflow-y-auto -mx-2">
          {currentRanking.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-2.5 py-6 text-foreground/70">
              <div className="flex h-14 w-14 items-center justify-center rounded-full border border-default-200/50 bg-default-100/70 dark:border-white/[0.075] dark:bg-white/[0.055]">
                <ChartColumn className="text-2xl text-foreground/55" />
              </div>
              <div className="text-sm font-medium text-foreground/75">{t('common.noData')}</div>
            </div>
          ) : (
            currentRanking.map((item, index) => {
              const maxTraffic = currentRanking[0]?.traffic || 0
              const percentage =
                maxTraffic > 0
                  ? Math.max(Math.sqrt(item.traffic / maxTraffic) * 100, 6)
                  : 6
              const ruleParts =
                rankingTab === 'rule' ? splitRuleLabel(item.name) : { label: item.name }

              return (
                <div
                  key={item.name}
                  className={`group flex items-center gap-2.5 rounded-xl px-2 py-1.5 transition-colors ${
                    rankingTab === 'rule'
                      ? 'cursor-pointer hover:bg-default-100/55 dark:hover:bg-white/[0.045]'
                      : 'hover:bg-default-100/40 dark:hover:bg-white/[0.03]'
                  }`}
                  onClick={() => rankingTab === 'rule' && onSelectRule(item.name)}
                >
                  {/* Rank Index */}
                  <span
                    className={`w-4 shrink-0 text-right font-mono text-xs tabular-nums ${
                      index < 3
                        ? 'font-semibold text-foreground/75'
                        : 'font-medium text-foreground/45'
                    }`}
                  >
                    {index + 1}
                  </span>

                  {/* Main Content */}
                  <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <div className="flex items-baseline justify-between gap-2">
                      {/* Name */}
                      <div className="min-w-0 truncate text-[13px]" title={item.name}>
                        {ruleParts.prefix && (
                          <span className="mr-1.5 text-[11px] font-normal text-foreground/45">
                            {ruleParts.prefix}
                          </span>
                        )}
                        <span className="font-medium text-foreground">{ruleParts.label}</span>
                      </div>
                      {/* Data */}
                      <div className="flex shrink-0 items-center gap-2 whitespace-nowrap tabular-nums">
                        {rankingTab === 'rule' && item.hits !== undefined && (
                          <>
                            <span className="inline-flex items-baseline text-xs text-foreground/75">
                              <span className="font-mono font-semibold">{item.hits}</span>
                              <span className="ml-0.5 text-[11px] font-normal text-foreground/50">
                                {t('stats.hitsSuffix')}
                              </span>
                            </span>
                            <span
                              aria-hidden="true"
                              className="h-3 w-px shrink-0 bg-default-300/60 dark:bg-white/[0.08]"
                            />
                          </>
                        )}
                        <span className="min-w-[4.75rem] text-right font-mono text-[13px] font-semibold text-foreground">
                          {calcTraffic(item.traffic)}
                        </span>
                      </div>
                    </div>

                    {/* Progress Bar */}
                    <div className="h-[3px] w-full overflow-hidden rounded-full bg-default-200/45 dark:bg-white/[0.05]">
                      <div
                        className="h-full rounded-full transition-all duration-500 ease-out"
                        style={{
                          width: `${percentage}%`,
                          background: RANKING_BAR_GRADIENT,
                          opacity: index < 3 ? 0.92 : 0.6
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

const TrafficRanking: React.FC<TrafficRankingProps> = ({
  session,
  today,
  week,
  month,
  route,
  ruleStats,
  ruleHitDetails,
  onSelectRule
}) => {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-2 h-full">
      <TrafficSummaryCard
        session={session}
        today={today}
        week={week}
        month={month}
        route={route}
      />
      <TrafficRankingCard
        ruleStats={ruleStats}
        ruleHitDetails={ruleHitDetails}
        onSelectRule={onSelectRule}
      />
    </div>
  )
}

export default TrafficRanking
