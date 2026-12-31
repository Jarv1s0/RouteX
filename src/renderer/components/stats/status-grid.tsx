import React, { useEffect, useMemo, useState } from 'react'
import { Card, CardBody, Tooltip } from '@heroui/react'
import { ArrowLeftRight, Clock, Globe, Server, Timer } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import { useAppStore } from '@renderer/store/use-app-store'
import { useConnectionsStore } from '@renderer/store/use-connections-store'
import { calcTraffic } from '@renderer/utils/calc'
import { resolveDelayLevel } from '@renderer/utils/delay-color'
import { DEFAULT_DELAY_THRESHOLDS } from '@shared/defaults/app'
import type { NetworkHealthStats } from '@shared/ipc-contract'
import {
  getAppUptime,
  getNetworkHealthStats,
  startNetworkHealthMonitor,
  stopNetworkHealthMonitor
} from '@renderer/api/stats'
import { ON, onIpc } from '@renderer/utils/ipc-channels'
import { CARD_STYLES } from '@renderer/utils/card-styles'
import { useI18n } from '@renderer/i18n'

const LATENCY_VALUE_CLASS = 'tracking-tight tabular-nums'

interface StatValueParts {
  primary: string
  unit?: string
}

const formatLatencyParts = (latency: number | null | undefined): StatValueParts => {
  const value = latency ?? -1
  if (value < 0) return { primary: '--' }
  if (value === 0) return { primary: 'TIMEOUT' }
  return { primary: String(value), unit: 'ms' }
}

const splitFormattedTraffic = (formatted: string): StatValueParts => {
  const parts = formatted.trim().split(/\s+/)
  if (parts.length <= 1) {
    return { primary: parts[0] || '0' }
  }
  return {
    primary: parts[0],
    unit: parts.slice(1).join(' ')
  }
}

const getLatencyValueClass = (
  latency: number | null | undefined,
  thresholds: { good: number; fair: number }
): string => {
  const colorClass = (() => {
    switch (resolveDelayLevel(latency, thresholds)) {
      case 'unknown':
        return 'text-foreground/60'
      case 'good':
        return 'text-emerald-600 dark:text-emerald-400'
      case 'fair':
        return 'text-amber-600 dark:text-amber-400'
      case 'timeout':
      case 'poor':
        return 'text-danger'
    }
  })()

  return `${colorClass} ${LATENCY_VALUE_CLASS}`
}

const formatUptime = (seconds: number | null, daysUnit: string): string => {
  if (seconds === null) return '00:00:00'
  const diff = Math.max(0, Math.floor(seconds))
  const days = Math.floor(diff / 86400)
  const hours = Math.floor((diff % 86400) / 3600)
  const minutes = Math.floor((diff % 3600) / 60)
  const secs = diff % 60
  const clock = `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`
  return days > 0 ? `${days}${daysUnit} ${clock}` : clock
}

const StatusGrid: React.FC = () => {
  const { t } = useI18n()
  const delayThresholds = useAppStore(
    useShallow((state) => state.appConfig?.delayThresholds ?? DEFAULT_DELAY_THRESHOLDS)
  )
  const [uptimeSeconds, setUptimeSeconds] = useState<number | null>(null)
  const [healthStats, setHealthStats] = useState<NetworkHealthStats | null>(null)
  const networkLatency = healthStats?.currentLatency ?? -1
  const dnsLatency = healthStats?.currentDnsLatency ?? -1

  const connectionCount = useConnectionsStore((state) => state.connectionCount)
  const memory = useConnectionsStore((state) => state.memory)
  const memoryUsage = useMemo(() => calcTraffic(memory), [memory])
  const uptime = useMemo(
    () => formatUptime(uptimeSeconds, t('stats.days')),
    [t, uptimeSeconds]
  )

  useEffect(() => {
    let startTime: number | null = null
    let cancelled = false
    let healthMonitorActive = false
    let startHealthMonitorTimer: ReturnType<typeof setTimeout> | null = null

    const updateUptime = (): void => {
      if (!startTime || document.hidden) return
      const diff = Math.max(0, Math.floor((Date.now() - startTime) / 1000))
      setUptimeSeconds(diff)
    }

    // Initial fetch
    getAppUptime()
      .then((seconds) => {
        if (cancelled) return
        startTime = Date.now() - seconds * 1000
        updateUptime()
      })
      .catch(() => {
        if (cancelled) return
        startTime = Date.now()
        updateUptime()
      })

    const syncNetworkHealth = async (): Promise<void> => {
      try {
        const stats = await getNetworkHealthStats()
        if (cancelled || document.hidden) return
        setHealthStats(stats)
      } catch {
        if (cancelled) return
        setHealthStats(null)
      }
    }

    const activateHealthMonitor = (): void => {
      if (cancelled || document.hidden || healthMonitorActive) return
      healthMonitorActive = true
      void startNetworkHealthMonitor()
      void syncNetworkHealth()
    }

    const pauseHealthMonitor = (): void => {
      if (startHealthMonitorTimer) {
        clearTimeout(startHealthMonitorTimer)
        startHealthMonitorTimer = null
      }
      if (!healthMonitorActive) return
      healthMonitorActive = false
      void stopNetworkHealthMonitor()
    }

    const interval = setInterval(updateUptime, 1000)
    const handleVisibilityChange = (): void => {
      if (document.hidden) {
        pauseHealthMonitor()
        return
      }
      updateUptime()
      activateHealthMonitor()
    }
    document.addEventListener('visibilitychange', handleVisibilityChange)

    const onNetworkHealthUpdate = (info: NetworkHealthStats) => {
      if (document.hidden) return
      setHealthStats(info)
    }
    const offNetworkHealth = onIpc(ON.networkHealth, onNetworkHealthUpdate)
    if (!document.hidden) {
      startHealthMonitorTimer = setTimeout(() => {
        startHealthMonitorTimer = null
        activateHealthMonitor()
      }, 600)
    }

    return () => {
      cancelled = true
      pauseHealthMonitor()
      clearInterval(interval)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      offNetworkHealth()
    }
  }, [])

  const latencyDetailsTooltip = useMemo(() => {
    if (!healthStats || healthStats.testCount <= 0) {
      return null
    }

    const avgLabel = healthStats.avgLatency > 0 ? `${healthStats.avgLatency} ms` : '--'
    const jitterLabel = healthStats.avgLatency > 0 ? `${healthStats.jitter} ms` : '--'

    return (
      <div className="grid grid-cols-[auto_auto] gap-x-4 gap-y-1 py-0.5 text-xs tabular-nums">
        <span className="text-foreground/65">{t('stats.avgLatency')}</span>
        <span className="text-right font-mono font-medium text-foreground">{avgLabel}</span>
        <span className="text-foreground/65">{t('stats.jitter')}</span>
        <span className="text-right font-mono font-medium text-foreground">{jitterLabel}</span>
        <span className="text-foreground/65">{t('stats.packetLoss')}</span>
        <span className="text-right font-mono font-medium text-foreground">
          {healthStats.packetLoss}%
        </span>
        <span className="text-foreground/65">{t('stats.uptimeRate')}</span>
        <span className="text-right font-mono font-medium text-foreground">
          {healthStats.uptime}%
        </span>
      </div>
    )
  }, [healthStats, t])

  const stats: Array<{
    label: string
    parts: StatValueParts
    icon: React.ElementType
    valueClass: string
    tooltip?: React.ReactNode
  }> = [
    {
      label: t('stats.uptime'),
      parts: { primary: uptime || '00:00:00' },
      icon: Clock,
      valueClass: 'text-foreground tracking-tight tabular-nums'
    },
    {
      label: t('stats.connections'),
      parts: { primary: String(connectionCount ?? 0) },
      icon: ArrowLeftRight,
      valueClass: 'text-foreground tracking-tight tabular-nums'
    },
    {
      label: t('stats.memory'),
      parts: splitFormattedTraffic(memoryUsage || '0 B'),
      icon: Server,
      valueClass: 'text-foreground tracking-tight tabular-nums'
    },
    {
      label: t('stats.networkLatency'),
      parts: formatLatencyParts(networkLatency),
      icon: Globe,
      valueClass: getLatencyValueClass(networkLatency, delayThresholds),
      tooltip: latencyDetailsTooltip
    },
    {
      label: t('stats.dnsLatency'),
      parts: formatLatencyParts(dnsLatency),
      icon: Timer,
      valueClass: getLatencyValueClass(dnsLatency, { good: 50, fair: 100 })
    }
  ]

  return (
    <Card className={`${CARD_STYLES.BASE} ${CARD_STYLES.INACTIVE} w-full`}>
      <CardBody className="px-3 py-2.5">
        <div className="grid grid-cols-2 gap-x-3 gap-y-2 md:flex md:items-stretch md:gap-0 md:divide-x divide-default-200/55 dark:divide-white/[0.06]">
          {stats.map((stat) => {
            const metricBody = (
              <div className="flex items-center justify-start md:justify-center gap-1.5 min-w-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <stat.icon className="h-3.5 w-3.5 shrink-0 text-foreground/45" />
                  <span
                    className="truncate text-xs font-medium text-foreground/60"
                    title={stat.label}
                  >
                    {stat.label}
                  </span>
                </div>
                <div className="flex items-baseline gap-0.5 shrink-0 whitespace-nowrap">
                  <span
                    className={`font-semibold leading-none ${
                      stat.parts.primary === 'TIMEOUT' ? 'text-xs' : 'text-[14px]'
                    } ${stat.valueClass}`}
                  >
                    {stat.parts.primary}
                  </span>
                  {stat.parts.unit && (
                    <span className="shrink-0 text-[10px] font-medium text-foreground/55">
                      {stat.parts.unit}
                    </span>
                  )}
                </div>
              </div>
            )

            return (
              <div
                key={stat.label}
                className="flex items-center justify-start md:flex-auto md:justify-center min-w-0 md:px-2 md:first:pl-0 md:last:pr-0 last:col-span-2"
              >
                {stat.tooltip ? (
                  <Tooltip content={stat.tooltip} placement="bottom" delay={150}>
                    <div className="min-w-0 cursor-default">{metricBody}</div>
                  </Tooltip>
                ) : (
                  metricBody
                )}
              </div>
            )
          })}
        </div>
      </CardBody>
    </Card>
  )
}

export default StatusGrid
