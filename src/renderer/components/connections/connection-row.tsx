import React, { memo, useMemo, useCallback } from 'react'
import { Button } from '@heroui/react'
import { EyeOff, Trash2, X } from 'lucide-react'
import { TranslationKey } from '@renderer/i18n'
import MihomoIcon from '@renderer/components/base/mihomo-icon'
import { isMihomoProcessPath } from '@renderer/utils/mihomo-process'
import { calcTraffic } from '@renderer/utils/calc'
import { getConnectionHideRule } from './shared'
import { DEFAULT_COLUMN_WIDTHS, RIGHT_ALIGN_COLUMNS } from './columns'
import {
  getConnectionStartTime,
  getConnectionChainDisplay,
  formatDurationFromStartMs,
  getConnectionHost,
  getConnectionType,
  getConnectionRule,
  getConnectionRowRenderKey
} from './connection-row-utils'

export interface RowProps {
  conn: ControllerConnectionDetail
  isSelected: boolean
  onRowClick: (conn: ControllerConnectionDetail) => void
  onClose: (id: string) => void
  visibleColumns: string[]
  columnWidths: Record<string, number>
  columnStyles: Record<string, React.CSSProperties>
  pinnedColumns?: Record<string, boolean>
  iconMap: Record<string, string>
  appNameCache: Record<string, string>
  displayIcon: boolean
  displayAppName: boolean
  onContextMenu?: (conn: ControllerConnectionDetail, event: React.MouseEvent) => void
  hiddenRules?: Set<string>
  t: (key: TranslationKey, values?: Record<string, string | number>) => string
  locale: string
  timeRefreshTrigger?: number
}

const ConnectionRowComponent: React.FC<RowProps> = ({
  conn,
  isSelected,
  onRowClick,
  onClose,
  visibleColumns,
  columnWidths,
  columnStyles,
  pinnedColumns,
  iconMap,
  appNameCache,
  displayIcon,
  displayAppName,
  onContextMenu,
  hiddenRules,
  t
}) => {
  const isHidden = useMemo(() => {
    if (!hiddenRules) return false
    return hiddenRules.has(getConnectionHideRule(conn))
  }, [hiddenRules, conn])

  const processPath = conn.metadata.processPath || ''
  const iconUrl = displayIcon ? iconMap[processPath] || '' : ''
  const appName = displayAppName && processPath ? appNameCache[processPath] : undefined
  const processName =
    appName || conn.metadata.process?.replace(/\.exe$/, '') || conn.metadata.sourceIP || '-'
  const useMihomoIcon =
    displayIcon &&
    (isMihomoProcessPath(conn.metadata.processPath) || isMihomoProcessPath(conn.metadata.process))

  const getColumnValue = (col: string): string => {
    switch (col) {
      case 'host':
        return getConnectionHost(conn)
      case 'process':
        return processName
      case 'type':
        return getConnectionType(conn)
      case 'rule':
        return getConnectionRule(conn)
      case 'chains':
        return getConnectionChainDisplay(conn)
      case 'downloadSpeed':
        return conn.downloadSpeed ? `${calcTraffic(conn.downloadSpeed)}/s` : '0 B/s'
      case 'uploadSpeed':
        return conn.uploadSpeed ? `${calcTraffic(conn.uploadSpeed)}/s` : '0 B/s'
      case 'download':
        return calcTraffic(conn.download)
      case 'upload':
        return calcTraffic(conn.upload)
      case 'time':
        return formatDurationFromStartMs(getConnectionStartTime(conn), t)
      case 'sourceIP':
        return conn.metadata.sourceIP || '-'
      case 'sourcePort':
        return conn.metadata.sourcePort || '-'
      case 'destinationIP':
        return conn.metadata.destinationIP || '-'
      case 'sniffHost':
        return conn.metadata.sniffHost || '-'
      case 'inboundName':
        return conn.metadata.inboundName || '-'
      case 'inboundUser':
        return conn.metadata.inboundUser || '-'
      default:
        return '-'
    }
  }

  const renderCell = (col: string) => {
    if (col === 'close') {
      const actionLabel = conn.isActive ? t('connections.column.close') : t('common.delete')
      return (
        <div className="flex items-center" onClick={(event) => event.stopPropagation()}>
          <Button
            isIconOnly
            size="sm"
            variant="light"
            className="w-6 h-6 min-w-6"
            onPress={() => onClose(conn.id)}
            aria-label={actionLabel}
            title={actionLabel}
          >
            {conn.isActive ? (
              <X className="text-warning" />
            ) : (
              <Trash2 className="text-danger" />
            )}
          </Button>
        </div>
      )
    }

    if (col === 'process') {
      return (
        <div className="flex items-center gap-2.5 truncate">
          {displayIcon && (
            <div className="w-6 h-6 rounded-full bg-default-200/45 dark:bg-white/[0.06] flex items-center justify-center shrink-0">
              {useMihomoIcon ? (
                <MihomoIcon className="w-4 h-4 text-foreground/75" />
              ) : iconUrl ? (
                <img src={iconUrl} className="w-4 h-4 object-contain" alt="" />
              ) : (
                <span className="w-1.5 h-1.5 rounded-full bg-default-400/80" />
              )}
            </div>
          )}
          <span className="truncate flex items-center gap-1.5" title={processName}>
            {processName}
            {isHidden && (
              <span className="text-foreground/55" title={t('connections.hiddenTitle')}>
                <EyeOff className="w-3 h-3" />
              </span>
            )}
          </span>
        </div>
      )
    }

    if (col === 'chains') {
      const chains = getColumnValue('chains')
      return (
        <div className="flex items-center truncate" title={chains}>
          <span className={conn.chains && conn.chains[0] === 'DIRECT' ? '' : 'text-primary'}>
            {chains}
          </span>
        </div>
      )
    }

    if (col === 'downloadSpeed') {
      const downloadSpeed = getColumnValue('downloadSpeed')
      return (
        <div
          className={`flex items-center justify-end font-data-numeric ${conn.downloadSpeed ? 'text-purple-500 dark:text-[var(--rt-traffic-down)]' : 'text-foreground/70'}`}
        >
          {downloadSpeed}
        </div>
      )
    }

    if (col === 'uploadSpeed') {
      const uploadSpeed = getColumnValue('uploadSpeed')
      return (
        <div
          className={`flex items-center justify-end font-data-numeric ${conn.uploadSpeed ? 'text-cyan-500 dark:text-[var(--rt-traffic-up)]' : 'text-foreground/70'}`}
        >
          {uploadSpeed}
        </div>
      )
    }

    const isRightAlign = RIGHT_ALIGN_COLUMNS.includes(col)
    const color = ['time'].includes(col) ? 'text-foreground/75' : ''
    const isMono = [
      'sourceIP',
      'sourcePort',
      'destinationIP',
      'sniffHost',
      'download',
      'upload'
    ].includes(col)
    const isDataNumeric = ['download', 'upload'].includes(col)

    const value = getColumnValue(col)

    return (
      <div
        className={`flex items-center truncate ${isRightAlign ? 'justify-end' : ''} ${color} ${isMono && !isDataNumeric ? 'font-mono' : ''} ${isDataNumeric ? 'font-data-numeric' : ''}`}
        title={value}
      >
        {value}
      </div>
    )
  }

  const handleContextMenu = useCallback(
    (e: React.MouseEvent) => {
      onContextMenu?.(conn, e)
    },
    [onContextMenu, conn]
  )

  return (
    <>
      {visibleColumns.map((col, colIndex) => {
        const isPinned = Boolean(pinnedColumns?.[col])
        const hasLeftIndicator = colIndex === 0 && isSelected
        const shadowClass =
          isPinned && hasLeftIndicator
            ? 'shadow-[inset_3px_0_0_0_hsl(var(--heroui-primary)),inset_0_0_0_9999px_hsl(var(--heroui-primary)/0.1)]'
            : isPinned && isSelected
              ? 'shadow-[inset_0_0_0_9999px_hsl(var(--heroui-primary)/0.1)]'
              : hasLeftIndicator
                ? 'shadow-[inset_3px_0_0_0_hsl(var(--heroui-primary))]'
                : ''
        return (
          <td
            key={col}
            className={`rt-table-cell px-3 py-2.5 text-sm border-b border-default-200/45 dark:border-white/[0.055] transition-colors ${
              isPinned
                ? isSelected
                  ? 'rt-table-pinned-cell bg-white/92 dark:bg-[#181D25]/96 backdrop-blur-md'
                  : 'rt-table-pinned-cell bg-white/90 dark:bg-[#14171D]/95 backdrop-blur-md'
                : ''
            } ${shadowClass}`}
            style={{ ...columnStyles[col], width: columnWidths[col] || DEFAULT_COLUMN_WIDTHS[col] }}
            data-selected={isSelected}
            onClick={() => onRowClick(conn)}
            onContextMenu={handleContextMenu}
          >
            {renderCell(col)}
          </td>
        )
      })}
    </>
  )
}

export const ConnectionRow = memo(ConnectionRowComponent, (prev, next) => {
  return (
    prev.conn.id === next.conn.id &&
    prev.conn.upload === next.conn.upload &&
    prev.conn.download === next.conn.download &&
    prev.conn.uploadSpeed === next.conn.uploadSpeed &&
    prev.conn.downloadSpeed === next.conn.downloadSpeed &&
    prev.conn.isActive === next.conn.isActive &&
    getConnectionRowRenderKey(prev.conn) === getConnectionRowRenderKey(next.conn) &&
    prev.isSelected === next.isSelected &&
    prev.columnWidths === next.columnWidths &&
    prev.visibleColumns === next.visibleColumns &&
    prev.columnStyles === next.columnStyles &&
    prev.pinnedColumns === next.pinnedColumns &&
    prev.iconMap === next.iconMap &&
    prev.appNameCache === next.appNameCache &&
    prev.displayIcon === next.displayIcon &&
    prev.displayAppName === next.displayAppName &&
    prev.hiddenRules === next.hiddenRules &&
    prev.locale === next.locale &&
    prev.timeRefreshTrigger === next.timeRefreshTrigger
  )
})
