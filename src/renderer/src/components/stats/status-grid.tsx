import React, { useEffect, useMemo, useState } from 'react'
import { Card, CardBody } from '@heroui/react'
import { ArrowLeftRight, Clock, Globe, Server, Timer } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import { useAppStore } from '@renderer/store/use-app-store'
import { useConnectionsStore } from '@renderer/store/use-connections-store'
import { calcTraffic } from '@renderer/utils/calc'
import { resolveDelayLevel } from '@renderer/utils/delay-color'
import { DEFAULT_DELAY_THRESHOLDS } from '../../../../shared/defaults/app'
import {
  getAppUptime,
  getNetworkHealthStats,
  startNetworkHealthMonitor,
  stopNetworkHealthMonitor
} from '@renderer/api/stats'
import { ON, onIpc } from '@renderer/utils/ipc-channels'
import { CARD_STYLES } from '@renderer/utils/card-styles'
import { useI18n } from '@renderer/i18n'

const LATENCY_VALUE_CLASS = 'font-mono tracking-tight tabular-nums'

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

const MUTED_ICON_CHIP_CLASS = `${CARD_STYLES.STATS_ICON_CHIP} h-5 w-5 rounded-md`

const StatusGrid: React.FC = () => {
  const { t } = useI18n()
  const delayThresholds = useAppStore(
    useShallow((state) => state.appConfig?.delayThresholds ?? DEFAULT_DELAY_THRESHOLDS)
  )
  const [uptime, setUptime] = useState<string>('00:00:00')
  const [dnsLatency, setDnsLatency] = useState<number>(-1)
  const [networkLatency, setNetworkLatency] = useState<number>(-1)

  const connectionCount = useConnectionsStore((state) => state.connectionCount)
  const memory = useConnectionsStore((state) => state.memory)
  const memoryUsage = useMemo(() => calcTraffic(memory), [memory])

  useEffect(() => {
    let startTime: number | null = null
    let cancelled = false
    let startHealthMonitorTimer: ReturnType<typeof setTimeout> | null = null

    const updateUptime = (): void => {
      if (!startTime || document.hidden) return
      const now = Date.now()
      const diff = Math.max(0, Math.floor((now - startTime) / 1000))
      const days = Math.floor(diff / 86400)
      const hours = Math.floor((diff % 86400) / 3600)
      const minutes = Math.floor((diff % 3600) / 60)
      const secs = diff % 60
      let timeStr = ''
      if (days > 0) timeStr += `${days}${t('stats.days')} `
      timeStr += `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`
      setUptime(timeStr)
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
        if (cancelled) return
        setNetworkLatency(stats.currentLatency)
        setDnsLatency(stats.currentDnsLatency)
      } catch {
        if (cancelled) return
        setNetworkLatency(-1)
        setDnsLatency(-1)
      }
    }

    const interval = setInterval(updateUptime, 1000)
    const handleVisibilityChange = (): void => {
      if (!document.hidden) {
        updateUptime()
      }
    }
    document.addEventListener('visibilitychange', handleVisibilityChange)

    const onNetworkHealthUpdate = (info: { currentLatency: number; currentDnsLatency: number }) => {
      setNetworkLatency(info.currentLatency)
      setDnsLatency(info.currentDnsLatency)
    }
    const offNetworkHealth = onIpc(ON.networkHealth, onNetworkHealthUpdate)
    startHealthMonitorTimer = setTimeout(() => {
      if (cancelled) {
        return
      }
      void startNetworkHealthMonitor()
      void syncNetworkHealth()
    }, 600)

    return () => {
      cancelled = true
      if (startHealthMonitorTimer) {
        clearTimeout(startHealthMonitorTimer)
      }
      clearInterval(interval)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      offNetworkHealth()
      void stopNetworkHealthMonitor()
    }
  }, [t])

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
      valueClass: 'text-foreground font-mono tracking-tight tabular-nums'
    },
    {
      label: t('stats.connections'),
      parts: { primary: String(connectionCount ?? 0) },
      icon: ArrowLeftRight,
      valueClass: 'text-foreground font-mono tracking-tight tabular-nums'
    },
    {
      label: t('stats.memory'),
      parts: splitFormattedTraffic(memoryUsage || '0 B'),
      icon: Server,
      valueClass: 'text-foreground font-mono tracking-tight tabular-nums'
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
      <CardBody className="p-3">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5 md:gap-0 md:divide-x divide-default-200/60 dark:divide-white/[0.06]">
          {stats.map((stat, index) => (
            <div
              key={stat.label}
              className={`flex flex-col items-start justify-center gap-1 last:col-span-2 md:last:col-span-1 ${
                index > 0 ? 'md:pl-3' : ''
              } ${index < stats.length - 1 ? 'md:pr-3' : ''}`}
            >
              <div className="flex items-center gap-1.5 min-w-0 max-w-full">
                <div className={MUTED_ICON_CHIP_CLASS}>
                  <stat.icon className="text-[11px]" />
                </div>
                <span className="truncate text-[11px] font-medium text-foreground/70">
                  {stat.label}
                </span>
              </div>
              <div className="flex items-baseline gap-1 min-w-0 max-w-full pl-0.5">
                <span
                  className={`truncate font-bold leading-tight ${
                    stat.parts.primary === 'TIMEOUT' ? 'text-sm' : 'text-[19px]'
                  } ${stat.valueClass}`}
                >
                  {stat.parts.primary}
                </span>
                {stat.parts.unit && (
                  <span className="shrink-0 text-[11px] font-semibold text-foreground/65 font-mono">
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
