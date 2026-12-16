import { Button, Progress } from '@heroui/react'
import { useI18n } from '@renderer/i18n'
import { calcTraffic } from '@renderer/utils/calc'
import { CARD_STYLES } from '@renderer/utils/card-styles'
import { X } from 'lucide-react'
import React from 'react'
import type { GeoDataDownloadStatusEvent } from '../../../../shared/ipc'

function formatDownloadSourceHost(source: string): string {
  if (!source) return ''
  try {
    return ` · ${new URL(source).host}`
  } catch {
    return ''
  }
}

interface GeoDownloadProgressProps {
  event: GeoDataDownloadStatusEvent
  label: string
  onCancel?: () => void
  className?: string
  showHeader?: boolean
}

/**
 * 统一的 Geo 数据库下载与校验进度条，供 GeoData 管理行与配置切换按需补齐横幅复用。
 */
const GeoDownloadProgress: React.FC<GeoDownloadProgressProps> = ({
  event,
  label,
  onCancel,
  className = '',
  showHeader = false
}) => {
  const { t } = useI18n()

  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      {showHeader && (
        <div className="flex items-center justify-between gap-2 text-xs font-medium text-foreground">
          <span className="truncate">{label}</span>
          {onCancel && (
            <Button
              isIconOnly
              size="sm"
              variant="light"
              className={`${CARD_STYLES.MANAGEMENT_ACTION_BUTTON} text-danger-600 dark:text-danger-400 hover:bg-danger/10`}
              aria-label={t('resources.cancelDownloadItem', { name: label })}
              title={t('resources.cancelDownloadItem', { name: label })}
              onPress={onCancel}
            >
              <X className="text-[14px]" />
            </Button>
          )}
        </div>
      )}
      <Progress
        size="sm"
        color="primary"
        aria-label={label}
        isIndeterminate={event.status === 'verifying' || !event.totalBytes}
        value={event.progress}
        classNames={{ track: 'h-1' }}
      />
      <div className="flex items-center justify-between text-[11px] text-foreground/55">
        <span>
          {event.status === 'verifying'
            ? t('resources.verifyingFile')
            : t('resources.downloadingProgress', {
                source: formatDownloadSourceHost(event.source),
                attempt: String(event.attempt)
              })}
        </span>
        <span className="tabular-nums">
          {calcTraffic(event.downloadedBytes)}
          {event.totalBytes ? ` / ${calcTraffic(event.totalBytes)}` : ''}
        </span>
      </div>
    </div>
  )
}

export default GeoDownloadProgress
