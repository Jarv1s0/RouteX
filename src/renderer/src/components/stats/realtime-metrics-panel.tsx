import React, { Suspense, useEffect, useMemo, useState } from 'react'
import { Card, CardBody } from '@heroui/react'
import { Cpu, Link } from 'lucide-react'
import { useTheme } from 'next-themes'
import type { EChartsCoreOption } from 'echarts/core'
import { useConnectionsStore } from '@renderer/store/use-connections-store'
import { CARD_STYLES } from '@renderer/utils/card-styles'
import { useI18n } from '@renderer/i18n'
import { APP_SANS_FONT_FAMILY } from '@renderer/utils/fonts'

const TrafficEChart = React.lazy(() => import('./traffic-echart'))
const MAX_POINTS = 32

const HEADER_ICON_CHIP_CLASS = `${CARD_STYLES.STATS_ICON_CHIP} h-6 w-6 rounded-lg`

interface MetricPoint {
  active: number
  tracked: number
  memory: number
  index: number
}

let recentMetricPoints: MetricPoint[] = []

interface MetricSeries {
  name: string
  values: number[]
  color: string
  darkColor?: string
  dashed?: boolean
}

interface MiniMetricChartProps {
  title: string
  icon: React.ElementType
  series: MetricSeries[]
  axisValueFormatter?: (value: number) => string
  yAxisLeft?: number
  minInterval?: number
  metrics: Array<{
    label: string
    value: string
    className: string
  }>
}

function getInitialMetricPoints(): MetricPoint[] {
  return recentMetricPoints.slice()
}

const formatIntegerValue = (value: number): string => `${Math.round(value)}`

const MEMORY_UNITS = ['B', 'KB', 'MB', 'GB', 'TB'] as const

function scaleMemoryValue(byte: number): { value: number; unit: (typeof MEMORY_UNITS)[number] } {
  let value = byte
  let unitIndex = 0

  while (value >= 1024 && unitIndex < MEMORY_UNITS.length - 1) {
    value /= 1024
    unitIndex += 1
  }

  return { value, unit: MEMORY_UNITS[unitIndex] }
}

const formatMemoryValue = (byte: number): string => {
  const { value, unit } = scaleMemoryValue(byte)
  return unit === 'B' ? `${Math.round(value)} B` : `${value.toFixed(1)} ${unit}`
}

const formatMemoryAxisValue = (byte: number): string => {
  const { value, unit } = scaleMemoryValue(byte)
  return unit === 'B' ? `${Math.round(value)} B` : `${Number(value.toFixed(1))} ${unit}`
}

function MiniMetricChart({
  title,
  icon: Icon,
  series,
  axisValueFormatter = formatIntegerValue,
  yAxisLeft = 36,
  minInterval,
  metrics
}: MiniMetricChartProps) {
  const { theme, systemTheme } = useTheme()
  const isDark = (theme === 'system' ? systemTheme : theme) === 'dark'

  const chartOption = useMemo(() => {
    const axisLabelColor = isDark ? 'rgba(182, 192, 208, 0.72)' : 'rgba(71, 85, 105, 0.82)'
    const splitLineColor = isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(100, 116, 139, 0.14)'
    const pointCount = Math.max(...series.map((item) => item.values.length), 1)
    const displayCount = pointCount === 1 ? 2 : pointCount
    const labels = Array.from({ length: displayCount }, (_, index) => String(index + 1))

    return {
      animation: false,
      textStyle: {
        fontFamily: APP_SANS_FONT_FAMILY
      },
      grid: {
        top: 10,
        right: 8,
        bottom: 6,
        left: yAxisLeft,
        containLabel: false
      },
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: labels,
        axisLine: {
          show: false
        },
        axisTick: {
          show: false
        },
        axisLabel: {
          show: false
        }
      },
      yAxis: {
        type: 'value',
        splitNumber: 3,
        ...(minInterval ? { minInterval } : {}),
        axisLine: {
          show: false
        },
        axisTick: {
          show: false
        },
        splitLine: {
          lineStyle: {
            color: splitLineColor,
            type: 'dashed'
          }
        },
        axisLabel: {
          color: axisLabelColor,
          fontSize: 10,
          inside: false,
          margin: 8,
          formatter: axisValueFormatter
        }
      },
      series: series.map((item) => {
        const lineColor = isDark && item.darkColor ? item.darkColor : item.color
        const normalizedValues =
          item.values.length === 1 ? [item.values[0], item.values[0]] : item.values
        return {
          name: item.name,
          type: 'line',
          color: lineColor,
          smooth: true,
          symbol: 'none',
          data: normalizedValues,
          lineStyle: {
            color: lineColor,
            width: item.dashed ? 1.5 : 2.25,
            type: item.dashed ? 'dashed' : 'solid',
            opacity: item.dashed ? 0.75 : 1,
            cap: 'round',
            join: 'round'
          },
          areaStyle: item.dashed
            ? undefined
            : {
                color: {
                  type: 'linear',
                  x: 0,
                  y: 0,
                  x2: 0,
                  y2: 1,
                  colorStops: [
                    { offset: 0, color: `${lineColor}38` },
                    { offset: 1, color: `${lineColor}05` }
                  ]
                }
              },
          emphasis: {
            disabled: true
          }
        }
      })
    } as EChartsCoreOption
  }, [axisValueFormatter, isDark, minInterval, series, yAxisLeft])

  return (
    <Card className={`${CARD_STYLES.BASE} ${CARD_STYLES.INACTIVE} h-full`}>
      <CardBody className="flex h-full min-h-[144px] flex-col p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <div className={HEADER_ICON_CHIP_CLASS}>
              <Icon className="text-sm" />
            </div>
            <span className="truncate text-sm font-bold text-foreground">{title}</span>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {metrics.map((metric) => (
              <div key={metric.label} className="flex min-w-0 items-baseline gap-1">
                <span className={`text-xs font-bold font-mono tabular-nums ${metric.className}`}>
                  {metric.value}
                </span>
                <span className="truncate text-[11px] font-medium text-foreground/65">
                  {metric.label}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-2 min-h-[96px] flex-1">
          <Suspense fallback={<div className="h-full w-full" />}>
            <TrafficEChart option={chartOption} />
          </Suspense>
        </div>
      </CardBody>
    </Card>
  )
}

const RealtimeMetricsPanel: React.FC = () => {
  const { t } = useI18n()
  const [points, setPoints] = useState<MetricPoint[]>(getInitialMetricPoints)

  // 以固定 1Hz 采样 store 状态，避免高连接场景下每秒触发数十次重渲染；窗口隐藏时暂停采样
  useEffect(() => {
    const sampleMetrics = (): void => {
      if (document.hidden) return
      const state = useConnectionsStore.getState()
      const active = state.connectionCount || state.activeConnections.length
      const tracked =
        state.trackedConnectionCount ||
        state.activeConnections.length + state.closedConnections.length

      setPoints((prev) => {
        const nextPoints = [
          ...prev,
          { active, tracked, memory: state.memory, index: Date.now() }
        ].slice(-MAX_POINTS)
        recentMetricPoints = nextPoints
        return nextPoints
      })
    }

    const handleVisibilityChange = (): void => {
      if (!document.hidden) {
        sampleMetrics()
      }
    }

    sampleMetrics()
    const timer = setInterval(sampleMetrics, 1000)
    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [])

  const latestPoint = points[points.length - 1]
  const activeCount = latestPoint?.active ?? 0
  const trackedCount = latestPoint?.tracked ?? 0
  const memory = latestPoint?.memory ?? 0
  const memoryPeak = useMemo(
    () => (points.length > 0 ? Math.max(...points.map((point) => point.memory)) : 0),
    [points]
  )

  return (
    <div className="grid h-full grid-cols-1 gap-2">
      <MiniMetricChart
        title={t('stats.connections')}
        icon={Link}
        minInterval={1}
        metrics={[
          {
            label: t('stats.active'),
            value: String(activeCount),
            className: 'text-blue-600 dark:text-blue-400'
          },
          {
            label: t('stats.tracked'),
            value: String(trackedCount),
            className: 'text-foreground/75'
          }
        ]}
        series={[
          {
            name: t('stats.active'),
            values: points.map((point) => point.active),
            color: '#3b82f6',
            darkColor: '#4b93f3'
          },
          {
            name: t('stats.tracked'),
            values: points.map((point) => point.tracked),
            color: '#64748b',
            darkColor: '#7b879a',
            dashed: true
          }
        ]}
      />
      <MiniMetricChart
        title={t('stats.memory')}
        icon={Cpu}
        metrics={[
          {
            label: t('stats.current'),
            value: formatMemoryValue(memory),
            className: 'stats-upload-accent'
          },
          {
            label: t('stats.peak'),
            value: formatMemoryValue(memoryPeak),
            className: 'text-foreground/75'
          }
        ]}
        series={[
          {
            name: t('stats.memory'),
            values: points.map((point) => point.memory),
            color: '#06b6d4',
            darkColor: '#38c6d9'
          }
        ]}
        axisValueFormatter={formatMemoryAxisValue}
        yAxisLeft={52}
      />
    </div>
  )
}

export default RealtimeMetricsPanel
