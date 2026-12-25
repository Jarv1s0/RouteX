import { Button, ModalBody, Spinner } from '@heroui/react'
import React, { useEffect, useState } from 'react'
import { Check, Copy, Network } from 'lucide-react'
import { getInterfaces } from '@renderer/api/mihomo'
import BaseModal, { BaseModalHeader } from '@renderer/components/base/base-modal'
import EmptyState from '@renderer/components/base/empty-state'
import { useCopyFeedback } from '@renderer/hooks/use-copy-feedback'
import { useI18n } from '@renderer/i18n'
import { CARD_STYLES } from '@renderer/utils/card-styles'
import { notifyError } from '@renderer/utils/notify'

interface Props {
  onClose: () => void
}

const InterfaceModal: React.FC<Props> = (props) => {
  const { t } = useI18n()
  const { onClose } = props
  const [info, setInfo] = useState<Record<string, NetworkInterfaceInfo[]>>({})
  const [loading, setLoading] = useState(true)
  const { isCopied, copy } = useCopyFeedback<string>({ timeoutMs: 1500 })

  useEffect(() => {
    let cancelled = false
    const loadInfo = async (): Promise<void> => {
      setLoading(true)
      try {
        const result = await getInterfaces()
        if (!cancelled) {
          setInfo(result)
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
    void loadInfo()
    return () => {
      cancelled = true
    }
  }, [])

  const entries = Object.entries(info)

  return (
    <BaseModal onClose={onClose} maxWidthPx={560}>
      <BaseModalHeader title={t('mihomo.networkInfo')} onClose={onClose} />
      <ModalBody className="px-6 pt-1 pb-6 max-h-[65vh] overflow-y-auto">
        {loading ? (
          <div className="flex items-center justify-center py-10">
            <Spinner size="sm" color="primary" />
          </div>
        ) : entries.length === 0 ? (
          <div className="py-6">
            <EmptyState compact icon={<Network />} title={t('common.noData')} />
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {entries.map(([key, value]) => (
              <div key={key} className={`${CARD_STYLES.DETAIL_SURFACE} overflow-hidden`}>
                <div className="flex items-center justify-between gap-2 px-3.5 py-2 border-b border-default-200/70 dark:border-white/[0.06] bg-default-100/55 dark:bg-white/[0.03]">
                  <span className="text-xs font-semibold text-foreground truncate" title={key}>
                    {key}
                  </span>
                  <span className="shrink-0 text-[11px] font-medium text-foreground/55">
                    {value.length}
                  </span>
                </div>
                <div className="divide-y divide-default-200/60 dark:divide-white/[0.05]">
                  {value.map((v) => {
                    const copyKey = `${key}:${v.address}`
                    const copied = isCopied(copyKey)

                    return (
                      <div
                        key={v.address}
                        className="flex items-center justify-between gap-3 px-3.5 py-2"
                      >
                        <span className="shrink-0 rounded-md border border-default-200/80 dark:border-white/[0.08] bg-default-100/70 dark:bg-white/[0.05] px-1.5 py-0.5 text-[10.5px] font-semibold text-foreground/70">
                          {v.family}
                        </span>
                        <span className="min-w-0 flex-1 text-right font-mono text-xs text-foreground/90 break-all select-text">
                          {v.address}
                        </span>
                        <Button
                          size="sm"
                          variant="light"
                          isIconOnly
                          radius="lg"
                          aria-label={t('common.copy')}
                          title={t('common.copy')}
                          className={`h-7 w-7 min-w-7 shrink-0 ${
                            copied
                              ? 'text-success bg-success/12'
                              : 'text-foreground/50 hover:text-foreground hover:bg-black/[0.05] dark:hover:bg-white/[0.08]'
                          }`}
                          onPress={() => void copy(v.address, copyKey)}
                        >
                          {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        </Button>
                      </div>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </ModalBody>
    </BaseModal>
  )
}

export default InterfaceModal
