import React from 'react'
import { calcTraffic } from '@renderer/utils/calc'
import { CARD_STYLES } from '@renderer/utils/card-styles'
import { useI18n } from '@renderer/i18n'
import AnimatedNumber from '@renderer/components/base/animated-number'

interface TrafficOverviewProps {
  sessionUpload: number
  sessionDownload: number
  todayUpload: number
  todayDownload: number
  sessionProxy: number
  sessionDirect: number
  weekUpload: number
  weekDownload: number
  monthUpload: number
  monthDownload: number
}

const PROXY_GRADIENT = 'linear-gradient(90deg, #3b82f6 0%, #60a5fa 100%)'
const DIRECT_GRADIENT = 'linear-gradient(90deg, #10b981 0%, #34d399 100%)'

interface FormattedTraffic {
  val: number
  unit: string
}

interface PeriodSummaryProps {
  label: string
  upload: number
  download: number
}

interface SplitRatios {
  primary: number
  secondary: number
}

function calculateSplitRatios(primary: number, total: number, minVisible = 1): SplitRatios {
  if (total <= 0) return { primary: 0, secondary: 0 }

  const secondary = Math.max(0, total - primary)
  if (primary <= 0) return { primary: 0, secondary: 100 }
  if (secondary <= 0) return { primary: 100, secondary: 0 }

  const primaryRatio = (primary / total) * 100
  const safePrimary = Math.max(minVisible, Math.min(100 - minVisible, primaryRatio))
  return { primary: safePrimary, secondary: 100 - safePrimary }
}

const PeriodSummary: React.FC<PeriodSummaryProps> = ({ label, upload, download }) => {
  const total = upload + download

  return (
    <div className={`min-w-0 px-2.5 py-2 ${CARD_STYLES.SUB_PANEL}`}>
      <div className="truncate text-[11px] font-medium text-foreground/70">{label}</div>
      <div className="mt-1 truncate text-[15px] font-bold leading-tight text-foreground font-mono tabular-nums">
        {calcTraffic(total)}
      </div>
      <div className="mt-1.5 flex flex-col gap-0.5 border-t border-default-200/45 pt-1.5 text-[10px] leading-tight text-foreground/70 font-mono tabular-nums dark:border-white/[0.06]">
        <div className="flex items-center justify-between gap-1 min-w-0">
          <span className="stats-upload-accent opacity-85">↑</span>
          <span className="truncate">{calcTraffic(upload)}</span>
        </div>
        <div className="flex items-center justify-between gap-1 min-w-0">
          <span className="stats-download-accent opacity-85">↓</span>
          <span className="truncate">{calcTraffic(download)}</span>
        </div>
      </div>
    </div>
  )
}

function getSplitPercentages(primary: number, total: number): { primary: string; secondary: string } {
  if (total <= 0) return { primary: '0%', secondary: '0%' }
  if (primary <= 0) return { primary: '0%', secondary: '100%' }
  if (primary >= total) return { primary: '100%', secondary: '0%' }

  const rawPrimary = (primary / total) * 100
  if (rawPrimary < 1) return { primary: '<1%', secondary: '>99%' }
  if (rawPrimary > 99) return { primary: '>99%', secondary: '<1%' }

  const roundedPrimary = Math.round(rawPrimary)
  return {
    primary: `${roundedPrimary}%`,
    secondary: `${100 - roundedPrimary}%`
  }
}

const TrafficOverview: React.FC<TrafficOverviewProps> = ({
  sessionUpload,
  sessionDownload,
  todayUpload,
  todayDownload,
  sessionProxy,
  sessionDirect,
  weekUpload,
  weekDownload,
  monthUpload,
  monthDownload
}) => {
  const { t } = useI18n()
  const [mounted, setMounted] = React.useState(false)

  React.useEffect(() => {
    setMounted(true)
  }, [])

  const sessionTotal = sessionUpload + sessionDownload
  const sessionRouteTotal = sessionProxy + sessionDirect

  const formatTraffic = (value: number): FormattedTraffic => {
    const formatted = calcTraffic(value)
    const parts = formatted.split(' ')
    const val = parseFloat(parts[0]) || 0
    const unit = parts[1] || 'B'
    return { val, unit }
  }

  const sessionTotalFormatted = formatTraffic(sessionTotal)

  const sessionRouteRatios = calculateSplitRatios(sessionProxy, sessionRouteTotal)
  const routePercentages = getSplitPercentages(sessionProxy, sessionRouteTotal)

  return (
    <div className="@container flex h-full w-full flex-col justify-between gap-2.5">
      {/* Hero: Session Total + Upload / Download */}
      <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-2">
        <div className="flex flex-col">
          <span className="text-xs font-medium text-foreground/70">
            {t('stats.sessionTotal')}
          </span>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="font-mono text-[32px] font-bold leading-none tracking-tight text-foreground tabular-nums">
              <AnimatedNumber
                end={sessionTotalFormatted.val}
                decimals={sessionTotalFormatted.val % 1 !== 0 ? 1 : 0}
                duration={1}
                preserveValue
              />
            </span>
            <span className="text-xs font-semibold text-foreground/65 font-mono">
              {sessionTotalFormatted.unit}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 pb-0.5">
          <div
            className="flex items-center gap-1 rounded-lg border border-cyan-500/20 bg-cyan-500/10 px-2.5 py-1 text-xs font-semibold font-mono tabular-nums stats-upload-accent dark:border-[#38C6D9]/22 dark:bg-[#38C6D9]/10"
            title={t('stats.upload')}
          >
            <span>↑</span>
            <span>{calcTraffic(sessionUpload)}</span>
          </div>
          <div
            className="flex items-center gap-1 rounded-lg border border-purple-500/20 bg-purple-500/10 px-2.5 py-1 text-xs font-semibold font-mono tabular-nums stats-download-accent dark:border-[#A799E2]/22 dark:bg-[#A799E2]/10"
            title={t('stats.download')}
          >
            <span>↓</span>
            <span>{calcTraffic(sessionDownload)}</span>
          </div>
        </div>
      </div>

      {/* Route Distribution */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2 text-xs tabular-nums">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="h-2 w-2 shrink-0 rounded-full bg-blue-500" />
            <span className="text-foreground/70 truncate">{t('page.profiles.useProxy')}</span>
            <span className="font-semibold text-foreground font-mono">
              {calcTraffic(sessionProxy)}
            </span>
            {sessionRouteTotal > 0 && (
              <span className="text-[11px] font-mono text-foreground/60">
                {routePercentages.primary}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 min-w-0">
            <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
            <span className="text-foreground/70 truncate">{t('stats.directRoute')}</span>
            <span className="font-semibold text-foreground font-mono">
              {calcTraffic(sessionDirect)}
            </span>
            {sessionRouteTotal > 0 && (
              <span className="text-[11px] font-mono text-foreground/60">
                {routePercentages.secondary}
              </span>
            )}
          </div>
        </div>

        <div className="flex h-2 w-full gap-0.5 overflow-hidden rounded-full bg-default-200/60 p-[1px] dark:bg-white/[0.075]">
          {sessionRouteTotal > 0 && (
            <>
              {sessionRouteRatios.primary > 0 && (
                <div
                  className="h-full rounded-full transition-[width] duration-700 ease-out"
                  style={{
                    width: mounted ? `${sessionRouteRatios.primary}%` : 0,
                    background: PROXY_GRADIENT
                  }}
                />
              )}
              {sessionRouteRatios.secondary > 0 && (
                <div
                  className="h-full rounded-full transition-[width] duration-700 ease-out"
                  style={{
                    width: mounted ? `${sessionRouteRatios.secondary}%` : 0,
                    background: DIRECT_GRADIENT
                  }}
                />
              )}
            </>
          )}
        </div>
      </div>

      {/* Period Summary: 3 Bento Tiles */}
      <div className="grid grid-cols-3 gap-2">
        <PeriodSummary label={t('stats.today')} upload={todayUpload} download={todayDownload} />
        <PeriodSummary label={t('stats.thisWeek')} upload={weekUpload} download={weekDownload} />
        <PeriodSummary label={t('stats.thisMonth')} upload={monthUpload} download={monthDownload} />
      </div>
    </div>
  )
}

export default TrafficOverview
