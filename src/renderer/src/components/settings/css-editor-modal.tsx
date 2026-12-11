import React, { useCallback } from 'react'
import BaseEditorModal from '@renderer/components/base/base-editor-modal'
import { useI18n } from '@renderer/i18n'
import { readTheme } from '@renderer/utils/theme-ipc'

interface Props {
  theme: string
  onCancel: () => void
  onConfirm: (script: string) => void
}

const CSSEditorModal: React.FC<Props> = ({ theme, onCancel, onConfirm }) => {
  const { t } = useI18n()
  const loadContent = useCallback(() => (theme ? readTheme(theme) : Promise.resolve('')), [theme])

  return (
    <BaseEditorModal
      title={t('settings.appearance.editTheme')}
      language="css"
      loadContent={loadContent}
      confirmText={t('common.confirm')}
      onSave={(value) => onConfirm(value)}
      onClose={onCancel}
    />
  )
}

export default CSSEditorModal
