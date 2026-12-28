import { Button } from '@heroui/react'
import React, { useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import BaseEditorModal from '@renderer/components/base/base-editor-modal'
import { useI18n } from '@renderer/i18n'
import { getProfileStr, setProfileStr } from '@renderer/api/profile'

interface Props {
  id: string
  isRemote: boolean
  onClose: () => void
}

const EditFileModal: React.FC<Props> = ({ id, isRemote, onClose }) => {
  const { t } = useI18n()
  const navigate = useNavigate()
  const loadContent = useCallback(() => getProfileStr(id), [id])

  return (
    <BaseEditorModal
      title={t('profiles.editProfile')}
      headerExtra={
        isRemote ? (
          <small className="text-foreground/75 font-normal">
            {t('profiles.remoteEditWarningPrefix')}
            <Button
              size="sm"
              color="primary"
              variant="light"
              className="app-nodrag"
              onPress={() => {
                onClose()
                navigate('/profiles?tab=overrides')
              }}
            >
              {t('profiles.overrides')}
            </Button>
            {t('profiles.remoteEditWarningSuffix')}
          </small>
        ) : undefined
      }
      language="yaml"
      yamlMode="config"
      loadContent={loadContent}
      enableDiff
      confirmUnsaved
      requireModifiedToSave
      saveFailedTitle={t('profiles.saveProfileFailed')}
      onSave={(value) => setProfileStr(id, value)}
      onClose={onClose}
    />
  )
}

export default EditFileModal
