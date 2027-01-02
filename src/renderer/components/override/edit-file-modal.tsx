import { Button } from '@heroui/react'
import React, { useCallback, useEffect, useState } from 'react'
import { ExternalLink, RotateCcw, ScrollText } from 'lucide-react'
import BaseEditorModal from '@renderer/components/base/base-editor-modal'
import ExecLogModal from './exec-log-modal'
import { useI18n } from '@renderer/i18n'
import { openFile } from '@renderer/api/file'
import {
  canRollbackOverride,
  getOverride,
  rollbackOverride,
  setOverride
} from '@renderer/api/override'
import { notifyError } from '@renderer/utils/notify'

interface Props {
  id: string
  language: 'javascript' | 'yaml'
  onRollbackSuccess?: () => void
  onClose: () => void
}

const EditFileModal: React.FC<Props> = ({ id, language, onRollbackSuccess, onClose }) => {
  const { t } = useI18n()
  const ext = language === 'javascript' ? 'js' : 'yaml'
  const [openLog, setOpenLog] = useState(false)
  const [rollbackAvailable, setRollbackAvailable] = useState(false)
  const [rollingBack, setRollingBack] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const loadContent = useCallback(() => getOverride(id, ext), [ext, id])

  useEffect(() => {
    let cancelled = false
    const syncRollbackState = async (): Promise<void> => {
      try {
        const available = await canRollbackOverride(id, ext)
        if (!cancelled) {
          setRollbackAvailable(available)
        }
      } catch {
        if (!cancelled) {
          setRollbackAvailable(false)
        }
      }
    }
    void syncRollbackState()
    return () => {
      cancelled = true
    }
  }, [ext, id])

  const handleRollback = async (): Promise<void> => {
    setRollingBack(true)
    try {
      await rollbackOverride(id, ext)
      onRollbackSuccess?.()
      setReloadKey((prev) => prev + 1)
      setRollbackAvailable(await canRollbackOverride(id, ext))
    } catch (error) {
      notifyError(error)
    } finally {
      setRollingBack(false)
    }
  }

  return (
    <>
      <BaseEditorModal
        title={
          language === 'javascript' ? t('override.editScriptTitle') : t('override.editConfigTitle')
        }
        headerActions={
          <>
            {language === 'javascript' && (
              <Button
                size="sm"
                variant="flat"
                radius="lg"
                startContent={<ScrollText className="w-3.5 h-3.5" />}
                className="h-7 min-w-0 px-2.5 text-xs font-medium text-foreground/75 hover:text-foreground"
                onPress={() => setOpenLog(true)}
              >
                {t('override.execLog')}
              </Button>
            )}
            {rollbackAvailable && (
              <Button
                size="sm"
                color="warning"
                variant="flat"
                radius="lg"
                isLoading={rollingBack}
                startContent={!rollingBack ? <RotateCcw className="w-3.5 h-3.5" /> : undefined}
                className="h-7 min-w-0 px-2.5 text-xs font-medium"
                onPress={() => void handleRollback()}
              >
                {t('override.rollback')}
              </Button>
            )}
            <Button
              size="sm"
              variant="flat"
              radius="lg"
              startContent={<ExternalLink className="w-3.5 h-3.5" />}
              className="h-7 min-w-0 px-2.5 text-xs font-medium text-foreground/75 hover:text-foreground"
              onPress={() => {
                void openFile('override', id, ext).catch(notifyError)
              }}
            >
              {t('common.openExternal')}
            </Button>
          </>
        }
        language={language}
        yamlMode="merge"
        loadContent={loadContent}
        reloadKey={reloadKey}
        enableDiff
        confirmUnsaved
        requireModifiedToSave
        saveFailedTitle={t('override.saveFailedTitle')}
        onSave={(value) => setOverride(id, ext, value)}
        onClose={onClose}
      />
      {openLog && <ExecLogModal id={id} onClose={() => setOpenLog(false)} />}
    </>
  )
}

export default EditFileModal
