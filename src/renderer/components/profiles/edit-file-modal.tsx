import { Button } from '@heroui/react'
import React, { useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { ExternalLink } from 'lucide-react'
import BaseEditorModal from '@renderer/components/base/base-editor-modal'
import { useI18n } from '@renderer/i18n'
import { openFile } from '@renderer/api/file'
import { getProfileStr, setProfileStr } from '@renderer/api/profile'
import { notifyError } from '@renderer/utils/notify'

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
      subtitle={
        isRemote ? (
          <>
            {t('profiles.remoteEditWarningPrefix')}
            <button
              type="button"
              className="app-nodrag mx-1 inline cursor-pointer rounded-sm border-0 bg-transparent p-0 font-medium text-primary underline decoration-primary/40 underline-offset-2 transition-colors hover:text-primary-600 hover:decoration-primary"
              onClick={() => {
                onClose()
                navigate('/profiles?tab=overrides')
              }}
            >
              {t('profiles.overrides')}
            </button>
            {t('profiles.remoteEditWarningSuffix')}
          </>
        ) : undefined
      }
      headerActions={
        <Button
          size="sm"
          variant="flat"
          radius="lg"
          startContent={<ExternalLink className="w-3.5 h-3.5" />}
          className="h-7 min-w-0 px-2.5 text-xs font-medium text-foreground/75 hover:text-foreground"
          onPress={() => {
            void openFile('profile', id).catch(notifyError)
          }}
        >
          {t('common.openExternal')}
        </Button>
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
