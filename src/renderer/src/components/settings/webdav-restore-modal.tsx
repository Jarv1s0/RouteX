import { Modal, ModalContent, ModalHeader, ModalBody, Button } from '@heroui/react'
import { useMainPaneModalContentStyle } from '@renderer/hooks/use-main-pane-modal-style'
import { relaunchApp } from '@renderer/api/app'
import { webdavDelete, webdavRestore } from '@renderer/utils/webdav-ipc'
import React, { useState } from 'react'
import { MdDeleteForever } from 'react-icons/md'
import SecondaryModalCloseButton from '@renderer/components/base/secondary-modal-close'
import {
  createSecondaryModalClassNames,
  SECONDARY_MODAL_HEADER_CLASSNAME
} from '@renderer/utils/modal-styles'
import { useI18n } from '@renderer/i18n'
import { notifyError } from '@renderer/utils/notify'
interface Props {
  filenames: string[]
  onClose: () => void
}
const WebdavRestoreModal: React.FC<Props> = (props) => {
  const { t } = useI18n()
  const { filenames: names, onClose } = props
  const modalContentStyle = useMainPaneModalContentStyle(480)
  const [filenames, setFilenames] = useState<string[]>(names)
  const [restoring, setRestoring] = useState(false)

  return (
    <Modal
      backdrop="blur"
      classNames={createSecondaryModalClassNames()}
      hideCloseButton
      isOpen={true}
      onOpenChange={onClose}
      scrollBehavior="inside"
    >
      <ModalContent style={modalContentStyle}>
        <ModalHeader className={SECONDARY_MODAL_HEADER_CLASSNAME}>
          <span className="text-sm font-semibold">{t('settings.webdav.restoreTitle')}</span>
          <SecondaryModalCloseButton onPress={onClose} />
        </ModalHeader>
        <ModalBody className="py-2 px-4 gap-1.5">
          {filenames.length === 0 ? (
            <div className="flex justify-center text-sm text-foreground/70">{t('settings.webdav.empty')}</div>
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
                  size="sm"
                  color="warning"
                  variant="flat"
                  className="min-w-8 px-2"
                  onPress={async () => {
                    try {
                      await webdavDelete(filename)
                      setFilenames(filenames.filter((name) => name !== filename))
                    } catch (e) {
                      notifyError(t('settings.webdav.deleteFailed', { error: String(e) }))
                    }
                  }}
                >
                  <MdDeleteForever className="text-lg" />
                </Button>
              </div>
            ))
          )}
        </ModalBody>
      </ModalContent>
    </Modal>
  )
}

export default WebdavRestoreModal
