import React, { useCallback } from 'react'
import BaseEditorModal from '@renderer/components/base/base-editor-modal'
import { useI18n } from '@renderer/i18n'
import { getOverride, setOverride } from '@renderer/utils/override-ipc'

interface Props {
  id: string
  language: 'javascript' | 'yaml'
  onClose: () => void
}

const EditFileModal: React.FC<Props> = ({ id, language, onClose }) => {
  const { t } = useI18n()
  const ext = language === 'javascript' ? 'js' : 'yaml'
  const loadContent = useCallback(() => getOverride(id, ext), [ext, id])

  return (
    <BaseEditorModal
      title={
        language === 'javascript' ? t('override.editScriptTitle') : t('override.editConfigTitle')
      }
      language={language}
      yamlMode="merge"
      loadContent={loadContent}
      enableDiff
      confirmUnsaved
      requireModifiedToSave
      saveFailedTitle={t('override.saveFailedTitle')}
      onSave={(value) => setOverride(id, ext, value)}
      onClose={onClose}
    />
  )
}

export default EditFileModal
