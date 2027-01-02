import React from 'react'
import { calcTraffic } from '@renderer/utils/calc'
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

const PROXY_GRADIENT = 'linear-gradient(90deg, #2563eb 0%, #60a5fa 100%)'

interface FormattedTraffic {
  val: number
  decimals: number
  unit: string
}

interface PeriodSummaryProps {
  label: string
  upload: number
  download: number
}

function calculatePrimaryRatio(primary: number, total: number, minVisible = 2): number {
  if (total <= 0 || primary <= 0) return 0
  if (primary >= total) return 100

  const ratio = (primary / total) * 100
  return Math.max(minVisible, Math.min(100 - minVisible, ratio))
}

const PeriodSummary: React.FC<PeriodSummaryProps> = ({ label, upload, download }) => {
  const total = upload + download

  return (
    <div className="min-w-0" title={`↑ ${calcTraffic(upload)}  ↓ ${calcTraffic(download)}`}>
      <div className="truncate text-[11px] font-medium text-foreground/55">{label}</div>
      <div className="mt-1 truncate text-[16px] font-semibold leading-tight tracking-tight text-foreground tabular-nums">
        {calcTraffic(total)}
      </div>
      <div className="mt-1.5 flex flex-col gap-0.5 text-[10.5px] leading-tight text-foreground/50 font-mono tabular-nums">
        <div className="flex items-center gap-1 min-w-0">
          <span className="stats-upload-accent opacity-80">↑</span>
          <span className="truncate">{calcTraffic(upload)}</span>
        </div>
        <div className="flex items-center gap-1 min-w-0">
          <span className="stats-download-accent opacity-80">↓</span>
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
    const frame = requestAnimationFrame(() => setMounted(true))
    return () => cancelAnimationFrame(frame)
  }, [])

  const sessionTotal = sessionUpload + sessionDownload
  const sessionRouteTotal = sessionProxy + sessionDirect

  const formatTraffic = (value: number): FormattedTraffic => {
    const formatted = calcTraffic(value)
    const parts = formatted.split(' ')
    const rawAmount = (parts[0] || '0').trim()
    const val = parseFloat(rawAmount) || 0
    const decimals = rawAmount.includes('.') ? rawAmount.split('.')[1].length : 0
    const unit = parts[1] || 'B'
    return { val, decimals, unit }
  }

  const sessionTotalFormatted = formatTraffic(sessionTotal)

  const proxyRatio = calculatePrimaryRatio(sessionProxy, sessionRouteTotal)
  const routePercentages = getSplitPercentages(sessionProxy, sessionRouteTotal)

  return (
    <div className="@container flex h-full w-full flex-col justify-between gap-3 pt-0.5">
      {/* Hero: Session Total + Upload / Download */}
      <div className="flex items-end justify-between gap-3">
        <div className="flex flex-col">
          <span className="text-xs font-medium text-foreground/60">
            {t('stats.sessionTotal')}
          </span>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-[34px] font-semibold leading-none tracking-tight text-foreground tabular-nums">
              <AnimatedNumber
                key={sessionTotalFormatted.unit}
                end={sessionTotalFormatted.val}
                decimals={sessionTotalFormatted.decimals}
                duration={0.35}
                preserveValue
              />
            </span>
            <span className="text-xs font-medium text-foreground/55">
              {sessionTotalFormatted.unit}
            </span>
          </div>
        </div>

        <div className="flex flex-col items-end gap-1 pb-0.5 text-xs font-mono tabular-nums">
          <div
            className="flex items-center gap-1.5 text-foreground/80"
            title={t('stats.upload')}
          >
            <span className="stats-upload-accent text-[11px] font-semibold">↑</span>
            <span className="font-semibold">{calcTraffic(sessionUpload)}</span>
          </div>
          <div
            className="flex items-center gap-1.5 text-foreground/80"
            title={t('stats.download')}
          >
            <span className="stats-download-accent text-[11px] font-semibold">↓</span>
            <span className="font-semibold">{calcTraffic(sessionDownload)}</span>
          </div>
        </div>
      </div>

      {/* Route Distribution */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2 text-xs tabular-nums">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-blue-500 dark:bg-blue-400" />
            <span className="text-foreground/60 truncate">{t('page.profiles.useProxy')}</span>
            <span className="font-semibold text-foreground font-mono">
              {calcTraffic(sessionProxy)}
            </span>
            {sessionRouteTotal > 0 && (
              <span className="text-[11px] font-mono text-foreground/45">
                {routePercentages.primary}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 min-w-0">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-default-300 dark:bg-white/25" />
            <span className="text-foreground/60 truncate">{t('stats.directRoute')}</span>
            <span className="font-semibold text-foreground font-mono">
              {calcTraffic(sessionDirect)}
            </span>
            {sessionRouteTotal > 0 && (
              <span className="text-[11px] font-mono text-foreground/45">
                {routePercentages.secondary}
              </span>
            )}
          </div>
        </div>

        <div className="h-1 w-full overflow-hidden rounded-full bg-default-200/75 dark:bg-white/[0.08]">
          {proxyRatio > 0 && (
            <div
              className="h-full rounded-full transition-[width] duration-700 ease-out"
              style={{
                width: mounted ? `${proxyRatio}%` : 0,
                background: PROXY_GRADIENT
              }}
            />
          )}
        </div>
      </div>

      {/* Period Summary: Borderless 3-Column Tray */}
      <div className="grid grid-cols-3 gap-3 rounded-xl bg-default-100/55 px-3 py-2.5 dark:bg-white/[0.03]">
        <PeriodSummary label={t('stats.today')} upload={todayUpload} download={todayDownload} />
        <PeriodSummary label={t('stats.thisWeek')} upload={weekUpload} download={weekDownload} />
        <PeriodSummary label={t('stats.thisMonth')} upload={monthUpload} download={monthDownload} />
      </div>
    </div>
  )
}

export default TrafficOverview
