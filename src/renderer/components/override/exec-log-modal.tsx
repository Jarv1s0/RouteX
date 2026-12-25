import { Button, ModalBody, Spinner } from '@heroui/react'
import React, { useEffect, useState } from 'react'
import { Check, Copy, FileText } from 'lucide-react'
import { getOverride } from '@renderer/api/override'
import BaseModal, { BaseModalHeader } from '@renderer/components/base/base-modal'
import EmptyState from '@renderer/components/base/empty-state'
import { useCopyFeedback } from '@renderer/hooks/use-copy-feedback'
import { useI18n } from '@renderer/i18n'
import { CARD_STYLES } from '@renderer/utils/card-styles'
import { notifyError } from '@renderer/utils/notify'

interface Props {
  id: string
  onClose: () => void
}

const ExecLogModal: React.FC<Props> = (props) => {
  const { id, onClose } = props
  const { t } = useI18n()
  const [logs, setLogs] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const { isCopied, copy } = useCopyFeedback({ timeoutMs: 1500 })
  const copied = isCopied()

  useEffect(() => {
    let cancelled = false
    const loadLog = async (): Promise<void> => {
      setLoading(true)
      try {
        const content = await getOverride(id, 'log')
        if (!cancelled) {
          setLogs(content.split('\n').filter(Boolean))
        }
      } catch (error) {
        if (!cancelled) {
          notifyError(error)
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }
    void loadLog()
    return () => {
      cancelled = true
    }
  }, [id])

  return (
    <BaseModal onClose={onClose} maxWidthPx={720}>
      <BaseModalHeader
        title={t('override.execLog')}
        onClose={onClose}
        actions={
          logs.length > 0 ? (
            <Button
              size="sm"
              variant="flat"
              radius="lg"
              startContent={
                copied ? <Check className="w-3.5 h-3.5 text-success" /> : <Copy className="w-3.5 h-3.5" />
              }
              className={`h-7 min-w-0 px-2.5 text-xs font-medium ${
                copied
                  ? 'bg-success/15 text-success'
                  : 'text-foreground/75 hover:text-foreground'
              }`}
              onPress={() => void copy(logs.join('\n'))}
            >
              {t('common.copy')}
            </Button>
          ) : undefined
        }
      />
      <ModalBody className="px-6 pt-1 pb-6">
        {loading ? (
          <div className="flex items-center justify-center py-10">
            <Spinner size="sm" color="primary" />
          </div>
        ) : logs.length === 0 ? (
          <div className="py-6">
            <EmptyState compact icon={<FileText />} title={t('common.noData')} />
          </div>
        ) : (
          <div className={`${CARD_STYLES.DETAIL_SURFACE} overflow-hidden`}>
            <pre className="max-h-[55vh] overflow-auto p-3.5 text-xs font-mono leading-relaxed text-foreground/85 whitespace-pre-wrap break-all select-text">
              {logs.join('\n')}
            </pre>
          </div>
        )}
      </ModalBody>
    </BaseModal>
  )
}

export default ExecLogModal
