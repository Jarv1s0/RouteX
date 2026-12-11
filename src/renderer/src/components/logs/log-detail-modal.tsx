import { ModalBody, Button } from '@heroui/react'
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Clock, Copy } from 'lucide-react'
import BaseModal, { BaseModalHeader } from '@renderer/components/base/base-modal'
import { useI18n } from '@renderer/i18n'
import {
  getLogTagBadgeClass,
  getLogTypeBadgeClass,
  parseLogPayload
} from '@renderer/utils/log-styles'
import { renderLogContent } from '@renderer/components/logs/log-highlight'

interface Props {
  log: ControllerLog & { time?: string }
  onClose: () => void
}

const LogDetailModal: React.FC<Props> = (props) => {
  const { log, onClose } = props
  const { t } = useI18n()
  const [copied, setCopied] = useState(false)
  const copyTimerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current)
      }
    }
  }, [])

  const parsed = useMemo(() => parseLogPayload(log.payload), [log.payload])
  const fullLog = `[${log.time || ''}] [${log.type.toUpperCase()}] ${log.payload}`

  const handleCopy = () => {
    navigator.clipboard?.writeText(fullLog)
    setCopied(true)
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current)
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopied(false)
    }, 1500)
  }

  return (
    <BaseModal
      size="lg"
      maxWidthPx={560}
      contentClassName="overflow-hidden"
      onClose={onClose}
    >
      <BaseModalHeader
        variant="compact"
        className="px-3 pt-2.5 pb-1.5"
        onClose={onClose}
        title={
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-sm font-bold tracking-tight">{t('page.logs.detail')}</span>
            <span
              className={`px-1.5 py-0.5 rounded-md border text-[10px] leading-none font-bold uppercase tracking-wider ${getLogTypeBadgeClass(log.type, 'detail')}`}
            >
              {log.type}
            </span>
            {parsed.tag && (
              <span
                className={`px-1.5 py-0.5 rounded-md border text-[10px] leading-none font-semibold ${getLogTagBadgeClass(parsed.tag)}`}
              >
                {parsed.tag}
              </span>
            )}
          </div>
        }
        actions={
          <Button
            size="sm"
            variant="flat"
            startContent={
              copied ? (
                <Check className="text-xs text-success" />
              ) : (
                <Copy className="text-xs" />
              )
            }
            className={`app-nodrag min-w-0 px-3 h-7 text-xs transition-colors ${
              copied
                ? 'bg-success/15 text-success'
                : 'bg-default-200/65 hover:bg-default-200 text-foreground/80 dark:bg-white/[0.08] dark:hover:bg-white/[0.14]'
            }`}
            onPress={handleCopy}
          >
            {t('common.copy')}
          </Button>
        }
      />

      <ModalBody className="px-2 pt-0.5 pb-2">
          <div className="rounded-[12px] border border-default-200/85 bg-white/95 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-white/12 dark:bg-zinc-900/60 overflow-hidden">
            <div className="flex items-center justify-between px-2.5 py-1.5 border-b border-default-200/70 dark:border-white/10 bg-default-100/70 dark:bg-white/[0.04] text-[11px] text-foreground/75">
              <div className="flex items-center gap-1.5 font-mono tabular-nums select-text">
                <Clock className="text-xs text-foreground/60" />
                <span>{log.time || '-'}</span>
                {log.shortTime && (
                  <span className="text-[10px] text-foreground/65">({log.shortTime})</span>
                )}
              </div>
              {parsed.quickFilterToken && parsed.quickFilterToken !== parsed.tag && (
                <span className="px-1.5 py-0.5 rounded bg-default-200/60 dark:bg-white/10 font-mono text-[10px] text-foreground/80 select-text">
                  {parsed.quickFilterToken}
                </span>
              )}
            </div>
            <div className="p-2.5 max-h-[50vh] overflow-y-auto">
              <pre className="text-[13px] font-mono leading-relaxed whitespace-pre-wrap break-all select-text text-foreground/90">
                {renderLogContent(parsed.rest)}
              </pre>
            </div>
          </div>
      </ModalBody>
    </BaseModal>
  )
}

export default LogDetailModal
