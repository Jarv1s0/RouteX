import React, { Suspense, useMemo, useState } from 'react'
import { Card, CardBody, Tabs, Tab } from '@heroui/react'
import type { EChartsCoreOption } from 'echarts/core'
import { useTheme } from 'next-themes'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { calcTraffic } from '@renderer/utils/calc'
import { CARD_STYLES } from '@renderer/utils/card-styles'
import { useI18n } from '@renderer/i18n'
import { useTrafficStore } from '@renderer/store/use-traffic-store'
import AnimatedNumber from '@renderer/components/base/animated-number'
import { APP_MONO_FONT_FAMILY, APP_SANS_FONT_FAMILY } from '@renderer/utils/fonts'

const TrafficEChart = React.lazy(() => import('./traffic-echart'))

interface TooltipSeriesParam {
  axisValueLabel?: string
  color: string
  seriesName: string
  value: number | string | [string | number, number]
}

type HistoryTab = 'realtime' | 'hourly'

function splitTrafficText(value: number, speed: boolean): { amount: string; unit: string } {
  const formatted = calcTraffic(value)
  const parts = formatted.split(' ')
  const amount = parts[0] || '0'
  const unit = `${parts[1] || 'B'}${speed ? '/s' : ''}`
  return { amount, unit }
}

const formatTrafficAxisLabel = (byte: number): string => {
  if (byte <= 0) return '0 B'
  if (byte < 1024) return `${Math.round(byte)} B`

  const units = ['KB', 'MB', 'GB', 'TB']
  let value = byte / 1024
  let unitIndex = 0
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024
    unitIndex += 1
  }

  const formatted = value >= 100 ? String(Math.round(value)) : String(Number(value.toFixed(1)))
  return `${formatted} ${units[unitIndex]}`
}

const RealtimeSpeedBadges = React.memo(function RealtimeSpeedBadges() {
  const latestTraffic = useTrafficStore((state) => state.trafficHistory.at(-1))
  const currentUploadSpeed = latestTraffic?.upload ?? 0
  const currentDownloadSpeed = latestTraffic?.download ?? 0

  const { amount: upAmount, unit: upUnit } = splitTrafficText(currentUploadSpeed, true)
  const { amount: downAmount, unit: downUnit } = splitTrafficText(currentDownloadSpeed, true)

  const numUp = parseFloat(upAmount) || 0
  const decUp = upAmount.includes('.') ? upAmount.split('.')[1].length : 0

  const numDown = parseFloat(downAmount) || 0
  const decDown = downAmount.includes('.') ? downAmount.split('.')[1].length : 0

  return (
    <div className="flex items-center gap-3.5">
      <div className="flex items-center gap-1.5 tabular-nums">
        <span className="size-1.5 rounded-full bg-cyan-500 dark:bg-[var(--rt-traffic-up)]" />
        <ArrowUp className="stats-upload-accent text-xs" />
        <span className="stats-upload-accent text-sm font-bold leading-none font-mono">
          <AnimatedNumber end={numUp} decimals={decUp} duration={1} preserveValue />
        </span>
        <span className="stats-upload-accent text-[11px] font-semibold uppercase tracking-wider opacity-80 leading-none">
          {upUnit}
        </span>
      </div>
      <div className="h-3 w-px bg-default-200/70 dark:bg-white/[0.08]" />
      <div className="flex items-center gap-1.5 tabular-nums">
        <span className="stats-download-dot size-1.5 rounded-full" />
        <ArrowDown className="stats-download-accent text-xs" />
        <span className="stats-download-accent text-sm font-bold leading-none font-mono">
          <AnimatedNumber end={numDown} decimals={decDown} duration={1} preserveValue />
        </span>
        <span className="stats-download-accent text-[11px] font-semibold uppercase tracking-wider opacity-80 leading-none">
          {downUnit}
        </span>
      </div>
    </div>
  )
})

// ─── 图表共享工具函数 ───

function formatHourLabel(hour: string): string {
  const parts = hour.split('-')
  return parts.length >= 4 ? `${parts[3]}:00` : hour
}

function getChartColors(isDark: boolean) {
  return {
    axisLabelColor: isDark ? 'rgba(182, 192, 208, 0.72)' : 'rgba(71, 85, 105, 0.82)',
    splitLineColor: isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(100, 116, 139, 0.14)',
    uploadColor: isDark ? '#38c6d9' : '#06b6d4',
    uploadAreaStart: isDark ? 'rgba(56, 198, 217, 0.22)' : 'rgba(6, 182, 212, 0.24)',
    uploadAreaEnd: isDark ? 'rgba(56, 198, 217, 0.01)' : 'rgba(6, 182, 212, 0.02)',
    downloadColor: isDark ? '#a799e2' : '#a855f7',
    downloadAreaStart: isDark ? 'rgba(167, 153, 226, 0.20)' : 'rgba(168, 85, 247, 0.24)',
    downloadAreaEnd: isDark ? 'rgba(167, 153, 226, 0.01)' : 'rgba(168, 85, 247, 0.02)'
  }
}

function createBaseChartOption(axisLabelColor: string, splitLineColor: string) {
  return {
    animation: false,
    textStyle: {
      fontFamily: APP_SANS_FONT_FAMILY
    },
    grid: {
      top: 12,
      right: 12,
      bottom: 22,
      left: 56,
      containLabel: false
    },
    tooltip: {
      trigger: 'axis' as const,
      confine: true,
      transitionDuration: 0,
      hideDelay: 120,
      backgroundColor: 'transparent',
      borderWidth: 0,
      shadowColor: 'transparent',
      padding: 0,
      textStyle: {
        fontFamily: APP_SANS_FONT_FAMILY
      }
    },
    xAxis: {
      type: 'category' as const,
      axisLine: {
        show: false
      },
      axisTick: {
        show: false
      },
      axisLabel: {
        color: axisLabelColor,
        fontSize: 10,
        hideOverlap: true
      }
    },
    yAxis: {
      type: 'value' as const,
      splitNumber: 4,
      axisLine: {
        show: false
      },
      axisTick: {
        show: false
      },
      splitLine: {
        lineStyle: {
          color: splitLineColor,
          type: 'dashed' as const
        }
      },
      axisLabel: {
        color: axisLabelColor,
        fontSize: 10,
        inside: false,
        margin: 10,
        formatter: (value: number) => formatTrafficAxisLabel(value)
      }
    }
  }
}

function createTooltipFormatter(speed: boolean): (params: unknown) => string {
  return (params: unknown) => {
    const tooltipParams = (Array.isArray(params) ? params : [params]) as TooltipSeriesParam[]
    const rows = tooltipParams
      .map((entry) => {
        const rawValue = Array.isArray(entry.value) ? entry.value[1] : entry.value
        const value = Number(rawValue)
        const { amount, unit } = splitTrafficText(value, speed)
        return `
            <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:6px;">
              <div style="display:flex;align-items:center;gap:8px;min-width:0;">
                <span style="width:8px;height:8px;border-radius:9999px;background:${entry.color};display:inline-block;flex:none;"></span>
                <span class="tooltip-series-name">${entry.seriesName}</span>
              </div>
              <div style="display:flex;align-items:baseline;justify-content:flex-end;gap:6px;min-width:0;flex:none;">
                <span style="color:${entry.color};font-weight:700;font-size:13px;line-height:1;font-family:${APP_MONO_FONT_FAMILY};">${amount}</span>
                <span class="tooltip-unit">${unit}</span>
              </div>
            </div>
          `
      })
      .join('')

    const label = tooltipParams[0]?.axisValueLabel ?? ''
    const uid = Math.random().toString(36).substring(7)
    return `
        <style>
          .traffic-glass-tooltip-${uid} {
            background: rgba(255, 255, 255, 0.84);
            backdrop-filter: blur(12px) saturate(150%);
            border: 1px solid rgba(255, 255, 255, 0.75);
            padding: 10px 12px;
            border-radius: 14px;
            box-shadow: 0 8px 24px rgba(15, 23, 42, 0.08);
            min-width: 156px;
          }
          .dark .traffic-glass-tooltip-${uid} {
            background: rgba(26, 30, 38, 0.94);
            border: 1px solid rgba(255, 255, 255, 0.095);
            box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08), 0 16px 36px rgba(0, 0, 0, 0.56);
          }
          .traffic-glass-tooltip-${uid} .tooltip-title {
            font-size: 12px;
            font-weight: 700;
            line-height: 1.1;
            color: #0f172a;
            margin-bottom: ${rows ? '8px' : '0'};
          }
          .dark .traffic-glass-tooltip-${uid} .tooltip-title {
            color: #f8fafc;
          }
          .traffic-glass-tooltip-${uid} .tooltip-series-name {
            color: #334155;
            font-size: 12px;
            white-space: nowrap;
          }
          .dark .traffic-glass-tooltip-${uid} .tooltip-series-name {
            color: #cbd5e1;
          }
          .traffic-glass-tooltip-${uid} .tooltip-unit {
            color: #475569;
            font-weight: 600;
            font-size: 11px;
            line-height: 1;
            white-space: nowrap;
          }
          .dark .traffic-glass-tooltip-${uid} .tooltip-unit {
            color: #94a3b8;
          }
        </style>
        <div class="traffic-glass-tooltip-${uid}">
          <div class="tooltip-title">${label}</div>
          ${rows}
        </div>
      `
  }
}

function createLineSeries(
  name: string,
  color: string,
  data: number[],
  areaStart: string,
  areaEnd: string
) {
  return {
    name,
    type: 'line',
    color,
    smooth: true,
    symbol: 'none',
    data,
    lineStyle: {
      color,
      width: 2.25,
      opacity: 1,
      cap: 'round',
      join: 'round'
    },
    areaStyle: {
      color: {
        type: 'linear',
        x: 0,
        y: 0,
        x2: 0,
        y2: 1,
        colorStops: [
          { offset: 0, color: areaStart },
          { offset: 1, color: areaEnd }
        ]
      }
    },
    emphasis: {
      disabled: true
    }
  }
}

function createBarSeries(name: string, color: string, data: number[]) {
  return {
    name,
    type: 'bar',
    barMaxWidth: 18,
    itemStyle: {
      color,
      borderRadius: [4, 4, 0, 0]
    },
    data
  }
}

// ─── 按数据依赖拆分的图表渲染器 ───
// RealtimeChartRenderer 仅订阅 trafficHistory（~1Hz 高频更新）
// HourlyChartRenderer 仅订阅 hourlyData（30s 低频刷新）
// 当用户切到"每小时"Tab 时，实时数据的订阅完全断开，不再触发任何重渲染

const RealtimeChartRenderer = React.memo(function RealtimeChartRenderer() {
  const { t } = useI18n()
  const { theme, systemTheme } = useTheme()
  const isDark = (theme === 'system' ? systemTheme : theme) === 'dark'
  const trafficHistory = useTrafficStore((state) => state.trafficHistory)

  const realtimeData = useMemo(
    () =>
      trafficHistory.reduce(
        (acc, item) => {
          acc.labels.push(item.time)
          acc.upload.push(item.upload)
          acc.download.push(item.download)
          return acc
        },
        { labels: [] as string[], upload: [] as number[], download: [] as number[] }
      ),
    [trafficHistory]
  )

  const chartOption = useMemo(() => {
    const {
      axisLabelColor,
      splitLineColor,
      uploadColor,
      uploadAreaStart,
      uploadAreaEnd,
      downloadColor,
      downloadAreaStart,
      downloadAreaEnd
    } = getChartColors(isDark)
    const baseOption = createBaseChartOption(axisLabelColor, splitLineColor)

    return {
      ...baseOption,
      tooltip: {
        ...baseOption.tooltip,
        axisPointer: {
          type: 'line',
          lineStyle: {
            color: isDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(148, 163, 184, 0.28)',
            type: 'dashed'
          }
        },
        formatter: createTooltipFormatter(true)
      },
      xAxis: {
        ...baseOption.xAxis,
        data: realtimeData.labels,
        axisLabel: {
          color: axisLabelColor,
          fontSize: 10,
          hideOverlap: true,
          interval: Math.max(Math.floor(realtimeData.labels.length / 4), 1),
          formatter: (value: string | number) => {
            const label = String(value)
            return label.length >= 8 ? label.substring(0, 8) : label
          }
        }
      },
      series: [
        createLineSeries(
          t('stats.uploadSpeed'),
          uploadColor,
          realtimeData.upload,
          uploadAreaStart,
          uploadAreaEnd
        ),
        createLineSeries(
          t('stats.downloadSpeed'),
          downloadColor,
          realtimeData.download,
          downloadAreaStart,
          downloadAreaEnd
        )
      ]
    } as EChartsCoreOption
  }, [isDark, realtimeData, t])

  return <TrafficEChart option={chartOption} />
})

const HourlyChartRenderer = React.memo(function HourlyChartRenderer() {
  const { t } = useI18n()
  const { theme, systemTheme } = useTheme()
  const isDark = (theme === 'system' ? systemTheme : theme) === 'dark'
  const hourlyData = useTrafficStore((state) => state.hourlyData)

  const formattedHourlyData = useMemo(() => {
    return (hourlyData || []).map((item) => ({
      ...item,
      label: formatHourLabel(item.hour)
    }))
  }, [hourlyData])

  const chartOption = useMemo(() => {
    const { axisLabelColor, splitLineColor, uploadColor, downloadColor } = getChartColors(isDark)
    const baseOption = createBaseChartOption(axisLabelColor, splitLineColor)
    const chartData = formattedHourlyData

    return {
      ...baseOption,
      tooltip: {
        ...baseOption.tooltip,
        axisPointer: {
          type: 'shadow',
          shadowStyle: {
            color: 'rgba(148, 163, 184, 0.12)'
          }
        },
        formatter: createTooltipFormatter(false)
      },
      xAxis: {
        ...baseOption.xAxis,
        data: chartData.map((item) => item.label),
        axisLabel: {
          color: axisLabelColor,
          fontSize: 10,
          interval: 2
        }
      },
      series: [
        createBarSeries(
          t('stats.upload'),
          uploadColor,
          chartData.map((item) => item.upload)
        ),
        createBarSeries(
          t('stats.download'),
          downloadColor,
          chartData.map((item) => item.download)
        )
      ]
    } as EChartsCoreOption
  }, [isDark, formattedHourlyData, t])

  return <TrafficEChart option={chartOption} />
})

const TrafficChart: React.FC = () => {
  const { t } = useI18n()
  const { theme, systemTheme } = useTheme()
  const { uploadColor, downloadColor } = getChartColors(
    (theme === 'system' ? systemTheme : theme) === 'dark'
  )
  const [historyTab, setHistoryTab] = useState<HistoryTab>('realtime')

  return (
    <Card className={`${CARD_STYLES.BASE} ${CARD_STYLES.INACTIVE} h-full`}>
      <CardBody className="flex h-full flex-col p-3">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <div className="flex min-w-0 items-center gap-3">
            <Tabs
              size="sm"
              classNames={CARD_STYLES.GLASS_TABS}
              selectedKey={historyTab}
              onSelectionChange={(key) => setHistoryTab(key as HistoryTab)}
            >
              <Tab key="realtime" title={t('stats.realtime')} />
              <Tab key="hourly" title={t('stats.hourly')} />
            </Tabs>
          </div>
          <div className="min-w-0 shrink-0">
            {historyTab === 'realtime' ? (
              <RealtimeSpeedBadges />
            ) : (
              <div className="flex items-center gap-3 text-xs font-medium text-foreground/75">
                <span className="flex items-center gap-1.5">
                  <span className="size-2 rounded-full" style={{ backgroundColor: uploadColor }} />
                  {t('stats.upload')}
                </span>
                <span className="flex items-center gap-1.5">
                  <span
                    className="size-2 rounded-full"
                    style={{ backgroundColor: downloadColor }}
                  />
                  {t('stats.download')}
                </span>
              </div>
            )}
          </div>
        </div>

        <div className="min-h-[200px] w-full flex-1">
          <Suspense fallback={<div className="h-full w-full" />}>
            {historyTab === 'realtime' ? <RealtimeChartRenderer /> : <HourlyChartRenderer />}
          </Suspense>
        </div>
      </CardBody>
    </Card>
  )
}

export default React.memo(TrafficChart)
