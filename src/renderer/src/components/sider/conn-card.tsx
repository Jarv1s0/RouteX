import { Button, Card, CardBody, Tooltip } from '@heroui/react'
import { CircleArrowDown, CircleArrowUp, Plug } from 'lucide-react'
import { useLocation } from 'react-router-dom'
import { calcTraffic } from '@renderer/utils/calc'
import { CARD_STYLES } from '@renderer/utils/card-styles'
import React, { useEffect, useState, useRef } from 'react'
import { navigateSidebarRoute, preloadSidebarRoute } from '@renderer/routes'
import { subscribeDesktopTraffic } from '@renderer/api/mihomo'
import { warmConnectionSnapshot } from '@renderer/store/use-connections-store'
import TrafficChart from './traffic-chart'
import { useI18n } from '@renderer/i18n'
import AnimatedNumber from '@renderer/components/base/animated-number'

const SIDEBAR_TRAFFIC_VISUAL_INTERVAL_MS = 1000

interface Props {
  iconOnly?: boolean
}

type TrafficTone = 'upload' | 'download'

const TRAFFIC_TONE_STYLES: Record<
  TrafficTone,
  {
    icon: string
    amount: string
    unit: string
  }
> = {
  upload: {
    icon: 'text-[12px] text-cyan-500 dark:text-[var(--rt-traffic-up)]',
    amount:
      'text-[15px] font-bold font-data-numeric tabular-nums leading-none text-cyan-500 dark:text-[var(--rt-traffic-up)]',
    unit: 'text-[9px] font-medium uppercase tracking-[0.1em] leading-none text-cyan-600/60 dark:text-[var(--rt-traffic-up)]/65'
  },
  download: {
    icon: 'text-[12px] text-purple-500 dark:text-[var(--rt-traffic-down)]',
    amount:
      'text-[15px] font-bold font-data-numeric tabular-nums leading-none text-purple-500 dark:text-[var(--rt-traffic-down)]',
    unit: 'text-[9px] font-medium uppercase tracking-[0.1em] leading-none text-purple-600/60 dark:text-[var(--rt-traffic-down)]/65'
  }
}

function splitTrafficValue(value: number): { amount: string; unit: string } {
  const text = calcTraffic(value)
  return {
    amount: text.replace(/[A-Za-z]/g, ''),
    unit: text.replace(/[^A-Za-z]/g, '')
  }
}

function SidebarTrafficValue({
  value,
  tone,
  icon: Icon
}: {
  value: number
  tone: TrafficTone
  icon: React.ElementType
}): React.JSX.Element {
  const { amount, unit } = splitTrafficValue(value)
  const styles = TRAFFIC_TONE_STYLES[tone]
  const numericAmount = parseFloat(amount) || 0
  const decimals = amount.includes('.') ? amount.split('.')[1].length : 0

  return (
    <div className="flex items-center gap-1.5">
      <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center">
        <Icon className={styles.icon} />
      </span>
      <div className="flex items-baseline gap-1">
        <AnimatedNumber
          end={numericAmount}
          decimals={decimals}
          duration={1}
          preserveValue
          className={styles.amount}
        />
        <span className={styles.unit}>{unit}/s</span>
      </div>
    </div>
  )
}

const ConnCard: React.FC<Props> = (props) => {
  const { iconOnly } = props
  const { t } = useI18n()

  const location = useLocation()
  const match = location.pathname.includes('/connections')
  const handleNavigate = (): void => {
    void warmConnectionSnapshot()
    navigateSidebarRoute('/connections')
  }
  const handlePreload = (): void => {
    preloadSidebarRoute('/connections')
    void warmConnectionSnapshot()
  }

  const [traffic, setTraffic] = useState({ upload: 0, download: 0 })
  const lastVisualUpdateAtRef = useRef(0)
  const lastVisibleTrafficRef = useRef({ upload: 0, download: 0 })

  const [trafficData, setTrafficData] = useState(() =>
    Array(16)
      .fill(0)
      .map((_, i) => ({ upload: 0, download: 0, index: i }))
  )
  const isWindowFocusedRef = useRef(!document.hidden)

  // 监听窗口焦点状态
  useEffect(() => {
    const handleVisibilityChange = (): void => {
      isWindowFocusedRef.current = !document.hidden
    }
    document.addEventListener('visibilitychange', handleVisibilityChange)
    return (): void => {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [])

  useEffect(() => {
    if (iconOnly) {
      return
    }

    const handleTraffic = async (info: ControllerTraffic): Promise<void> => {
      const now = Date.now()
      if (now - lastVisualUpdateAtRef.current < SIDEBAR_TRAFFIC_VISUAL_INTERVAL_MS) {
        return
      }
      lastVisualUpdateAtRef.current = now

      const nextTraffic = { upload: info.up, download: info.down }
      const trafficChanged =
        nextTraffic.upload !== lastVisibleTrafficRef.current.upload ||
        nextTraffic.download !== lastVisibleTrafficRef.current.download

      if (isWindowFocusedRef.current && trafficChanged) {
        lastVisibleTrafficRef.current = nextTraffic
        setTraffic(nextTraffic)
        setTrafficData((prev) => {
          const newData = [...prev]
          newData.shift()
          newData.push({ upload: info.up, download: info.down, index: Date.now() })
          return newData
        })
      }
    }

    return subscribeDesktopTraffic((info) => {
      void handleTraffic(info)
    }, true)
  }, [iconOnly])

  if (iconOnly) {
    return (
      <div className={`flex justify-center`}>
        <Tooltip content={t('sidebar.connections')} placement="right">
          <Button
            size="sm"
            isIconOnly
            aria-label={t('sidebar.connections')}
            color={match ? 'primary' : 'default'}
            variant={match ? 'solid' : 'light'}
            onFocus={handlePreload}
            onMouseEnter={handlePreload}
            onPress={handleNavigate}
          >
            <Plug className="text-[16px]" />
          </Button>
        </Tooltip>
      </div>
    )
  }

  return (
    <div className={`conn-card`}>
      <Card
        fullWidth
        isPressable
        onMouseEnter={handlePreload}
        onPress={handleNavigate}
        className={`group ${
          match ? CARD_STYLES.SIDEBAR_HERO_ACTIVE : CARD_STYLES.SIDEBAR_HERO_CARD
        } cursor-pointer`}
      >
        <CardBody className="py-3 px-4 h-[80px] flex flex-col justify-between relative overflow-hidden z-10 w-full">
          {/* Traffic Chart Layer (Pushed to bottom) */}
          <div className="absolute left-0 right-0 bottom-0 top-[20px] z-0 opacity-50 pointer-events-none">
            <TrafficChart data={trafficData} isActive={match} />
          </div>

          <div className="flex justify-between items-start relative z-10">
            <div className="flex items-center gap-1.5">
              <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center">
                <Plug
                  className={`text-[16px] transition-all duration-150 group-hover:scale-110 group-hover:text-primary ${
                    match ? 'text-primary' : 'text-foreground/80'
                  }`}
                />
              </span>
              <h3 className="text-sm font-semibold text-foreground">{t('sidebar.connections')}</h3>
            </div>
          </div>

          <div className="flex justify-between items-end relative z-10 mt-auto">
            <div className="flex items-center justify-between w-full">
              <SidebarTrafficValue value={traffic.upload} tone="upload" icon={CircleArrowUp} />
              <SidebarTrafficValue
                value={traffic.download}
                tone="download"
                icon={CircleArrowDown}
              />
            </div>
          </div>
        </CardBody>
      </Card>
    </div>
  )
}

export default React.memo(ConnCard, (prevProps, nextProps) => {
  return prevProps.iconOnly === nextProps.iconOnly
})
