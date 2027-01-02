import { Button, Card } from '@heroui/react'
import { calcTraffic } from '@renderer/utils/calc'
import { CARD_STYLES } from '@renderer/utils/card-styles'
import React, { memo, useCallback, useMemo } from 'react'
import type { PressEvent } from '@react-types/shared'
import { ArrowDown, ArrowUp, Eye, EyeOff, Trash2, X } from 'lucide-react'
import FlaggedName from '@renderer/components/base/flagged-name'
import { useI18n } from '@renderer/i18n'
import MihomoIcon from '@renderer/components/base/mihomo-icon'
import { isMihomoProcessPath } from '@renderer/utils/mihomo-process'
import { getNodeBadgeClass } from './shared'

const connectionItemStartTimeCache = new WeakMap<ControllerConnectionDetail, number>()

function getConnectionItemStartTime(info: ControllerConnectionDetail): number {
  const cached = connectionItemStartTimeCache.get(info)
  if (cached !== undefined) return cached

  const next = Date.parse(info.start || '') || 0
  connectionItemStartTimeCache.set(info, next)
  return next
}

function formatCompactDurationFromStartMs(startMs: number): string {
  const seconds = Math.max(0, Math.floor((Date.now() - startMs) / 1000))
  if (seconds < 60) return `${seconds}s`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m`
  const hours = Math.floor(minutes / 60)
  return `${hours}h`
}

function getConnectionItemRenderKey(info: ControllerConnectionDetail): string {
  const metadata = info.metadata
  return [
    metadata.process,
    metadata.processPath,
    metadata.host,
    metadata.destinationIP,
    metadata.remoteDestination,
    metadata.sourceIP,
    metadata.type,
    metadata.network,
    info.chains?.[0],
    info.rule,
    info.rulePayload
  ].join('|')
}

interface Props {
  index: number
  info: ControllerConnectionDetail
  displayIcon?: boolean
  iconUrl?: string
  displayName?: string
  selectedId?: string
  setSelected?: React.Dispatch<React.SetStateAction<ControllerConnectionDetail | undefined>>
  setIsDetailModalOpen?: React.Dispatch<React.SetStateAction<boolean>>
  close?: (id: string) => void
  hide?: (id: string) => void
  unhide?: (id: string) => void
  isHidden?: boolean
  timeRefreshTrigger?: number
  onContextMenu?: (conn: ControllerConnectionDetail, event: React.MouseEvent) => void
}

const ConnectionItemComponent: React.FC<Props> = ({
  info,
  displayIcon,
  iconUrl,
  displayName,
  selectedId,
  setSelected,
  setIsDetailModalOpen,
  close,
  hide,
  unhide,
  isHidden,
  timeRefreshTrigger,
  onContextMenu
}) => {
  const { t } = useI18n()
  const isSelected = info.id === selectedId
  const processName =
    displayName || info.metadata.process?.replace(/\.exe$/, '') || info.metadata.sourceIP || '-'
  const destination =
    info.metadata.host || info.metadata.destinationIP || info.metadata.remoteDestination || '-'
  const useMihomoIcon =
    displayIcon &&
    (isMihomoProcessPath(info.metadata.processPath) || isMihomoProcessPath(info.metadata.process))

  const timeAgo = useMemo(() => {
    return formatCompactDurationFromStartMs(getConnectionItemStartTime(info))
    // The clock token refreshes elapsed time even when the connection object is unchanged.
    // eslint-disable-next-line @eslint-react/exhaustive-deps
  }, [info, timeRefreshTrigger])

  const uploadSpeed = useMemo(() => calcTraffic(info.uploadSpeed || 0), [info.uploadSpeed])
  const downloadSpeed = useMemo(() => calcTraffic(info.downloadSpeed || 0), [info.downloadSpeed])
  const uploadTotal = useMemo(() => calcTraffic(info.upload || 0), [info.upload])
  const downloadTotal = useMemo(() => calcTraffic(info.download || 0), [info.download])
  const hasSpeed = (info.uploadSpeed || 0) > 0 || (info.downloadSpeed || 0) > 0
  const hasTraffic = (info.upload || 0) > 0 || (info.download || 0) > 0

  const handleCardPress = useCallback(() => {
    setSelected?.(info)
    setIsDetailModalOpen?.(true)
  }, [setSelected, setIsDetailModalOpen, info])

  const handleClose = useCallback(
    (_e: PressEvent) => {
      close?.(info.id)
    },
    [close, info.id]
  )

  const handleHide = useCallback(
    (_e: PressEvent) => {
      const id = info.id
      if (isHidden) {
        unhide?.(id)
      } else {
        hide?.(id)
      }
    },
    [isHidden, hide, unhide, info.id]
  )

  const handleContextMenu = useCallback(
    (e: React.MouseEvent) => {
      onContextMenu?.(info, e)
    },
    [onContextMenu, info]
  )

  return (
    <div className="px-2.5 pb-2" onContextMenu={handleContextMenu}>
      <Card
        as="div"
        isPressable
        shadow="none"
        className={`w-full group ${CARD_STYLES.BASE}
          ${isSelected ? CARD_STYLES.CONNECTION_ITEM_SELECTED : CARD_STYLES.CONNECTION_ITEM_CARD}
          data-[pressed=true]:scale-[0.995]
        `}
        radius="lg"
        onPress={handleCardPress}
      >
        <div className="w-full flex items-center py-2.5 px-3.5 gap-3">
          {displayIcon && (
            <div className="w-8 h-8 rounded-full bg-default-200/45 dark:bg-white/[0.06] dark:border dark:border-white/[0.06] flex items-center justify-center shrink-0">
              {useMihomoIcon ? (
                <MihomoIcon className="w-4.5 h-4.5 text-foreground/75" />
              ) : iconUrl ? (
                <img src={iconUrl} className="w-4.5 h-4.5 object-contain" alt="" />
              ) : (
                <span className="w-2 h-2 rounded-full bg-default-300/80" />
              )}
            </div>
          )}

          {/* Left: Process/Destination & Protocol/Node */}
          <div className="flex-1 min-w-0 flex flex-col gap-1.5">
            {/* Header Row */}
            <div className="flex items-center gap-1.5 text-[13px] min-w-0">
              <span className="font-semibold text-foreground flex items-center gap-1.5 shrink-0 max-w-[40%] truncate">
                <span className="truncate">{processName}</span>
                {isHidden && (
                  <span
                    className="inline-flex items-center shrink-0 text-foreground/60"
                    title={t('connections.hiddenTitle')}
                  >
                    <EyeOff className="text-[12px]" />
                  </span>
                )}
              </span>
              <span className="text-foreground/55 text-[11px] shrink-0">→</span>
              <span className="text-foreground/85 truncate font-mono text-[12.5px]">
                {destination}
              </span>
            </div>

            {/* Meta Row - Clean inline protocol + semantic node badge */}
            <div className="flex items-center gap-2 min-w-0">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-foreground/75 shrink-0">
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    !info.isActive
                      ? 'bg-danger shadow-sm shadow-danger/50'
                      : info.metadata.type === 'Inner'
                        ? 'bg-warning shadow-sm shadow-warning/50'
                        : info.metadata.type === 'Tun'
                          ? 'bg-primary shadow-sm shadow-primary/50'
                          : 'bg-default-400'
                  }`}
                />
                <span>
                  {info.metadata.type}·{info.metadata.network.toUpperCase()}
                </span>
              </span>

              <div className={`${getNodeBadgeClass(info.chains[0])} min-w-0 max-w-full`}>
                <FlaggedName
                  name={info.chains[0]}
                  className="text-[11px] leading-4 font-medium"
                />
              </div>
            </div>
          </div>

          {/* Right: Duration / Actions & Live Speed / Traffic */}
          <div className="flex flex-col items-end justify-between self-stretch shrink-0 min-w-[100px] gap-1.5">
            <div className="flex items-center justify-end relative h-6 w-full group/actions">
              <span
                className={`font-mono text-[11px] text-foreground/70 tabular-nums transition-opacity duration-150 ${isHidden ? 'opacity-0' : 'group-hover:opacity-0'}`}
              >
                {timeAgo}
              </span>

              <div
                className={`absolute right-0 top-0 flex items-center justify-end gap-1 transition-[opacity,transform] duration-200 ${isHidden ? 'opacity-100 translate-x-0' : 'opacity-0 translate-x-1.5 group-hover:opacity-100 group-hover:translate-x-0'}`}
              >
                {(hide || unhide) && (
                  <Button
                    color={isHidden ? 'primary' : 'default'}
                    variant={isHidden ? 'solid' : 'flat'}
                    isIconOnly
                    size="sm"
                    className={`h-6 w-6 min-w-[24px] transition-colors ${isHidden ? 'shadow-lg shadow-primary/40' : 'bg-default-100 hover:bg-default-200 dark:bg-white/[0.06] dark:hover:bg-white/[0.11] text-foreground/75 hover:text-foreground'}`}
                    onPress={handleHide}
                    aria-label={
                      isHidden ? t('connections.unhideConnection') : t('connections.hideConnection')
                    }
                    title={
                      isHidden ? t('connections.unhideConnection') : t('connections.hideConnection')
                    }
                  >
                    {isHidden ? (
                      <Eye className="text-[13px]" />
                    ) : (
                      <EyeOff className="text-[13px]" />
                    )}
                  </Button>
                )}
                <Button
                  color={info.isActive ? 'warning' : 'danger'}
                  variant="flat"
                  isIconOnly
                  size="sm"
                  className={`h-6 w-6 min-w-[24px] ${info.isActive ? 'bg-warning/10 text-warning hover:bg-warning/20' : 'bg-danger/10 text-danger hover:bg-danger/20'} ${isHidden ? 'hidden group-hover/actions:flex' : ''}`}
                  aria-label={
                    info.isActive ? t('connections.column.close') : t('common.delete')
                  }
                  onPress={handleClose}
                >
                  {info.isActive ? (
                    <X className="text-[13px]" />
                  ) : (
                    <Trash2 className="text-[13px]" />
                  )}
                </Button>
              </div>
            </div>

            {/* Speed or Total Traffic */}
            {(hasSpeed || hasTraffic) && (
              <div className="flex items-center gap-2 text-[11px] font-data-numeric tabular-nums">
                <span
                  className={`inline-flex items-center gap-0.5 ${
                    hasSpeed ? 'text-sky-500 dark:text-[var(--rt-traffic-up)] font-medium' : 'text-foreground/75'
                  }`}
                >
                  <ArrowUp className="text-[10px] opacity-80" />
                  <span>{hasSpeed ? `${uploadSpeed || '0 B'}/s` : uploadTotal || '0 B'}</span>
                </span>
                <span
                  className={`inline-flex items-center gap-0.5 ${
                    hasSpeed ? 'text-purple-500 dark:text-[var(--rt-traffic-down)] font-medium' : 'text-foreground/75'
                  }`}
                >
                  <ArrowDown className="text-[10px] opacity-80" />
                  <span>{hasSpeed ? `${downloadSpeed || '0 B'}/s` : downloadTotal || '0 B'}</span>
                </span>
              </div>
            )}
          </div>
        </div>
      </Card>
    </div>
  )
}

const ConnectionItem = memo(ConnectionItemComponent, (prevProps, nextProps) => {
  const wasSelected = prevProps.selectedId === prevProps.info.id
  const isSelected = nextProps.selectedId === nextProps.info.id

  return (
    prevProps.info.id === nextProps.info.id &&
    prevProps.info.upload === nextProps.info.upload &&
    prevProps.info.download === nextProps.info.download &&
    prevProps.info.uploadSpeed === nextProps.info.uploadSpeed &&
    prevProps.info.downloadSpeed === nextProps.info.downloadSpeed &&
    prevProps.info.isActive === nextProps.info.isActive &&
    getConnectionItemRenderKey(prevProps.info) === getConnectionItemRenderKey(nextProps.info) &&
    prevProps.iconUrl === nextProps.iconUrl &&
    prevProps.displayIcon === nextProps.displayIcon &&
    prevProps.displayName === nextProps.displayName &&
    wasSelected === isSelected &&
    prevProps.isHidden === nextProps.isHidden &&
    prevProps.timeRefreshTrigger === nextProps.timeRefreshTrigger
  )
})

export default ConnectionItem
