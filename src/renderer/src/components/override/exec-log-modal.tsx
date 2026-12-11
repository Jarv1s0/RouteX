import { ModalBody, Divider } from '@heroui/react'
import React, { useEffect, useState } from 'react'
import { FileText } from 'lucide-react'
import { getOverride } from '@renderer/utils/override-ipc'
import BaseModal, { BaseModalHeader } from '@renderer/components/base/base-modal'
import EmptyState from '@renderer/components/base/empty-state'
import { useI18n } from '@renderer/i18n'

interface Props {
  id: string
  onClose: () => void
}

const ExecLogModal: React.FC<Props> = (props) => {
  const { id, onClose } = props
  const { t } = useI18n()
  const [logs, setLogs] = useState<string[]>([])

  const getLog = async (): Promise<void> => {
    setLogs((await getOverride(id, 'log')).split('\n').filter(Boolean))
  }

  useEffect(() => {
    getLog()
  }, [])

  return (
    <BaseModal onClose={onClose} maxWidthPx={720}>
      <BaseModalHeader title={t('override.execLog')} onClose={onClose} />
      <ModalBody className="pb-6">
        {logs.length === 0 ? (
          <div className="py-6">
            <EmptyState compact icon={<FileText />} title={t('common.noData')} />
          </div>
        ) : (
          logs.map((log, index) => (
            <React.Fragment key={`${index}-${log}`}>
              <small className="break-all select-text">{log}</small>
              <Divider />
            </React.Fragment>
          ))
        )}
      </ModalBody>
    </BaseModal>
  )
}

export default ExecLogModal
