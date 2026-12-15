import { ModalBody, Button } from '@heroui/react'
import { relaunchApp } from '@renderer/api/app'
import { webdavDelete, webdavRestore } from '@renderer/api/webdav'
import React, { useState } from 'react'
import { CloudDownload, Trash2 } from 'lucide-react'
import BaseModal, { BaseModalHeader } from '@renderer/components/base/base-modal'
import EmptyState from '@renderer/components/base/empty-state'
import { useI18n } from '@renderer/i18n'
import { notifyError } from '@renderer/utils/notify'
interface Props {
  filenames: string[]
  onClose: () => void
}
const WebdavRestoreModal: React.FC<Props> = (props) => {
  const { t } = useI18n()
  const { filenames: names, onClose } = props
  const [filenames, setFilenames] = useState<string[]>(names)
  const [restoring, setRestoring] = useState(false)

  return (
    <BaseModal maxWidthPx={480} onClose={onClose}>
      <BaseModalHeader title={t('settings.webdav.restoreTitle')} onClose={onClose} />
      <ModalBody className="py-2 px-6 pb-4 gap-1.5">
        {filenames.length === 0 ? (
          <div className="py-6">
            <EmptyState icon={<CloudDownload />} title={t('settings.webdav.empty')} />
          </div>
        ) : (
          filenames.map((filename) => (
            <div className="flex gap-1.5" key={filename}>
              <Button
                size="sm"
                fullWidth
                isLoading={restoring}
                variant="flat"
                onPress={async () => {
                  setRestoring(true)
                  try {
                    await webdavRestore(filename)
                    await relaunchApp()
                  } catch (e) {
                    notifyError(t('settings.webdav.restoreFailed', { error: String(e) }))
                  } finally {
                    setRestoring(false)
                  }
                }}
              >
                {filename}
              </Button>
              <Button
                isIconOnly
                size="sm"
                color="danger"
                variant="flat"
                aria-label={t('common.delete')}
                title={t('common.delete')}
                onPress={async () => {
                  try {
                    await webdavDelete(filename)
                    setFilenames(filenames.filter((name) => name !== filename))
                  } catch (e) {
                    notifyError(t('settings.webdav.deleteFailed', { error: String(e) }))
                  }
                }}
              >
                <Trash2 className="text-base" />
              </Button>
            </div>
          ))
        )}
      </ModalBody>
    </BaseModal>
  )
}

export default WebdavRestoreModal
