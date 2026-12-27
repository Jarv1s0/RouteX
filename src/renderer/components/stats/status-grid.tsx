import React, { useEffect, useMemo, useState } from 'react'
import { Card, CardBody } from '@heroui/react'
import { ArrowLeftRight, Clock, Globe, Server, Timer } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import { useAppStore } from '@renderer/store/use-app-store'
import { useConnectionsStore } from '@renderer/store/use-connections-store'
import { calcTraffic } from '@renderer/utils/calc'
import { resolveDelayLevel } from '@renderer/utils/delay-color'
import { DEFAULT_DELAY_THRESHOLDS } from '@shared/defaults/app'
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
  const [dnsLatency, setDnsLatency] = useState<number>(-1)
  const [networkLatency, setNetworkLatency] = useState<number>(-1)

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
        setNetworkLatency(stats.currentLatency)
        setDnsLatency(stats.currentDnsLatency)
      } catch {
        if (cancelled) return
        setNetworkLatency(-1)
        setDnsLatency(-1)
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

    const onNetworkHealthUpdate = (info: { currentLatency: number; currentDnsLatency: number }) => {
      if (document.hidden) return
      setNetworkLatency(info.currentLatency)
      setDnsLatency(info.currentDnsLatency)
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

  const stats: Array<{
    label: string
    parts: StatValueParts
    icon: React.ElementType
    valueClass: string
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
      valueClass: getLatencyValueClass(networkLatency, delayThresholds)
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
        <div className="grid grid-cols-2 gap-x-3 gap-y-2 md:grid-cols-5 md:gap-0 md:divide-x divide-default-200/55 dark:divide-white/[0.06]">
          {stats.map((stat) => (
            <div
              key={stat.label}
              className="flex items-center justify-start md:justify-center gap-2 min-w-0 md:px-2 last:col-span-2 md:last:col-span-1"
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <stat.icon className="h-3.5 w-3.5 shrink-0 text-foreground/45" />
                <span className="truncate text-xs font-medium text-foreground/60">
                  {stat.label}
                </span>
              </div>
              <div className="flex items-baseline gap-0.5 shrink-0">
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
          ))}
        </div>
      </CardBody>
    </Card>
  )
}

export default StatusGrid
