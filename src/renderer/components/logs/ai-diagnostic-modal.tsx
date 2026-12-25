import React, { useCallback, useEffect, useState } from 'react'
import { Button, ModalBody, ModalFooter, Spinner } from '@heroui/react'
import { Check, Copy, RefreshCw, ShieldCheck } from 'lucide-react'
import BaseModal, { BaseModalHeader } from '@renderer/components/base/base-modal'
import { exportAiDiagnosticBundle, type AiDiagnosticBundleResult } from '@renderer/api/diagnostics'
import { useCopyFeedback } from '@renderer/hooks/use-copy-feedback'
import { useI18n } from '@renderer/i18n'
import { notifyError } from '@renderer/utils/notify'

interface AiDiagnosticModalProps {
  onClose: () => void
}

function formatByteSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  return `${(bytes / 1024).toFixed(1)} KB`
}

export const AiDiagnosticModal: React.FC<AiDiagnosticModalProps> = ({ onClose }) => {
  const { t } = useI18n()
  const [bundle, setBundle] = useState<AiDiagnosticBundleResult | null>(null)
  const [loading, setLoading] = useState(true)
  const { copiedKey, copy } = useCopyFeedback<'bundle'>({ timeoutMs: 1600 })

  const loadBundle = useCallback(async () => {
    setLoading(true)
    try {
      const result = await exportAiDiagnosticBundle()
      setBundle(result)
    } catch (error) {
      notifyError(error)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadBundle()
  }, [loadBundle])

  const handleCopy = async (): Promise<void> => {
    if (!bundle?.markdown) return
    await copy(bundle.markdown, 'bundle')
  }

  return (
    <BaseModal onClose={onClose} size="3xl" maxWidthPx={760}>
      <BaseModalHeader
        title={t('page.logs.aiDiagnostic.title')}
        subtitle={t('page.logs.aiDiagnostic.subtitle')}
        onClose={onClose}
      />

      <ModalBody className="py-3 gap-2.5">
        {loading ? (
          <div className="flex flex-col items-center justify-center gap-2 py-12 text-sm text-foreground/60">
            <Spinner size="sm" color="primary" />
            <span>{t('page.logs.aiDiagnostic.loading')}</span>
          </div>
        ) : bundle ? (
          <>
            <div className="flex items-center gap-2 rounded-lg bg-success/10 px-3 py-1.5 text-xs text-success-600 dark:text-success-400">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
              <span>
                {t('page.logs.aiDiagnostic.statsSummary', {
                  proxies: bundle.stats.redactedProxies,
                  urls: bundle.stats.redactedUrls,
                  secrets: bundle.stats.redactedSecrets,
                  paths: bundle.stats.redactedPaths,
                  size: formatByteSize(bundle.stats.bytes)
                })}
              </span>
            </div>

            <pre className="max-h-[52vh] overflow-auto rounded-xl bg-default-100/70 dark:bg-white/[0.04] p-3 text-xs leading-relaxed font-mono text-foreground/90 whitespace-pre-wrap break-all select-text">
              {bundle.markdown}
            </pre>
          </>
        ) : null}
      </ModalBody>

      <ModalFooter className="pt-2 pb-3 px-4 flex items-center justify-between">
        <Button
          size="sm"
          variant="flat"
          isDisabled={loading}
          startContent={<RefreshCw className="h-3.5 w-3.5" />}
          onPress={() => void loadBundle()}
        >
          {t('page.logs.aiDiagnostic.refresh')}
        </Button>

        <div className="flex items-center gap-2">
          <Button size="sm" variant="light" onPress={onClose}>
            {t('common.close')}
          </Button>
          <Button
            size="sm"
            color="primary"
            isDisabled={loading || !bundle?.markdown}
            startContent={
              copiedKey === 'bundle' ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )
            }
            onPress={() => void handleCopy()}
          >
            {copiedKey === 'bundle'
              ? t('page.logs.aiDiagnostic.copied')
              : t('page.logs.aiDiagnostic.copy')}
          </Button>
        </div>
      </ModalFooter>
    </BaseModal>
  )
}
