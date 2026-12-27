import { ModalBody, Button } from '@heroui/react'
import { relaunchApp } from '@renderer/api/app'
import { webdavDelete, webdavRestore } from '@renderer/api/webdav'
import React, { useState } from 'react'
import { CloudDownload, Trash2 } from 'lucide-react'
import ConfirmModal from '@renderer/components/base/base-confirm'
import BaseModal, { BaseModalHeader } from '@renderer/components/base/base-modal'
import EmptyState from '@renderer/components/base/empty-state'
import { useI18n } from '@renderer/i18n'
import { notifyError } from '@renderer/utils/notify'

interface Props {
  filenames: string[]
  onClose: () => void
}

type RestoreBusyAction = {
  kind: 'restore' | 'delete'
  filename: string
}

const WebdavRestoreModal: React.FC<Props> = (props) => {
  const { t } = useI18n()
  const { filenames: names, onClose } = props
  const [filenames, setFilenames] = useState<string[]>(names)
  const [busyAction, setBusyAction] = useState<RestoreBusyAction | null>(null)
  const [confirmTarget, setConfirmTarget] = useState<RestoreBusyAction | null>(null)

  const handleConfirmAction = async (): Promise<void> => {
    if (!confirmTarget || busyAction) return
    const { kind, filename } = confirmTarget
    setBusyAction({ kind, filename })
    try {
      if (kind === 'restore') {
        await webdavRestore(filename)
        await relaunchApp()
      } else {
        await webdavDelete(filename)
        setFilenames((prev) => prev.filter((name) => name !== filename))
      }
    } catch (e) {
      notifyError(
        t(kind === 'restore' ? 'settings.webdav.restoreFailed' : 'settings.webdav.deleteFailed', {
          error: String(e)
        })
      )
    } finally {
      setBusyAction(null)
    }
  }

  return (
    <>
      <BaseModal maxWidthPx={480} isDismissable={busyAction === null} onClose={onClose}>
        <BaseModalHeader title={t('settings.webdav.restoreTitle')} onClose={onClose} />
        <ModalBody className="py-2 px-6 pb-4 gap-1.5">
          {filenames.length === 0 ? (
            <div className="py-6">
              <EmptyState icon={<CloudDownload />} title={t('settings.webdav.empty')} />
            </div>
          ) : (
            filenames.map((filename) => {
              const isRestoringRow =
                busyAction?.kind === 'restore' && busyAction.filename === filename
              const isDeletingRow =
                busyAction?.kind === 'delete' && busyAction.filename === filename
              const isRowDisabled = busyAction !== null

              return (
                <div className="flex gap-1.5" key={filename}>
                  <Button
                    size="sm"
                    fullWidth
                    isLoading={isRestoringRow}
                    isDisabled={isRowDisabled && !isRestoringRow}
                    variant="flat"
                    onPress={() => setConfirmTarget({ kind: 'restore', filename })}
                  >
                    {filename}
                  </Button>
                  <Button
                    isIconOnly
                    size="sm"
                    color="danger"
                    variant="flat"
                    isLoading={isDeletingRow}
                    isDisabled={isRowDisabled && !isDeletingRow}
                    aria-label={t('common.delete')}
                    title={t('common.delete')}
                    onPress={() => setConfirmTarget({ kind: 'delete', filename })}
                  >
                    <Trash2 className="text-[14px]" />
                  </Button>
                </div>
              )
            })
          )}
        </ModalBody>
      </BaseModal>
      {confirmTarget && (
        <ConfirmModal
          title={
            confirmTarget.kind === 'restore'
              ? t('settings.webdav.confirmRestoreTitle')
              : t('settings.webdav.confirmDeleteTitle')
          }
          description={t(
            confirmTarget.kind === 'restore'
              ? 'settings.webdav.confirmRestoreDesc'
              : 'settings.webdav.confirmDeleteDesc',
            { filename: confirmTarget.filename }
          )}
          confirmText={
            confirmTarget.kind === 'restore'
              ? t('settings.webdav.confirmRestoreBtn')
              : t('common.delete')
          }
          confirmColor="danger"
          onChange={(open) => {
            if (!open) setConfirmTarget(null)
          }}
          onConfirm={handleConfirmAction}
        />
      )}
    </>
  )
}

export default WebdavRestoreModal
