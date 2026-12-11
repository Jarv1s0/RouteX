import React from 'react'
import BaseEditorModal from '@renderer/components/base/base-editor-modal'
import { useI18n } from '@renderer/i18n'

interface Props {
  script: string
  onCancel: () => void
  onConfirm: (script: string) => void
}

const PacEditorModal: React.FC<Props> = ({ script, onCancel, onConfirm }) => {
  const { t } = useI18n()

  return (
    <BaseEditorModal
      title={t('sysproxy.editPac')}
      language="javascript"
      initialValue={script}
      confirmText={t('common.confirm')}
      onSave={(value) => onConfirm(value)}
      onClose={onCancel}
    />
  )
}

export default PacEditorModal
