import React, { useMemo } from 'react'
import * as yaml from 'yaml'
import BaseEditorModal from '@renderer/components/base/base-editor-modal'
import { useI18n } from '@renderer/i18n'
import { notifyError } from '@renderer/utils/notify'

interface Props {
  bypass: string[]
  onCancel: () => void
  onConfirm: (bypass: string[]) => void
}

interface ParsedYaml {
  bypass?: string[]
}

const ByPassEditorModal: React.FC<Props> = ({ bypass, onCancel, onConfirm }) => {
  const { t } = useI18n()
  const initialValue = useMemo(() => yaml.stringify({ bypass }), [bypass])

  const handleSave = (value: string): boolean => {
    try {
      const parsed = yaml.parse(value) as ParsedYaml
      if (parsed && Array.isArray(parsed.bypass)) {
        onConfirm(parsed.bypass)
        return true
      }
      notifyError(t('sysproxy.yamlFormatError'))
      return false
    } catch (error) {
      notifyError(t('sysproxy.yamlParseFailed', { error: String(error) }))
      return false
    }
  }

  return (
    <BaseEditorModal
      title={t('sysproxy.editBypassYaml')}
      language="yaml"
      initialValue={initialValue}
      confirmText={t('common.confirm')}
      onSave={handleSave}
      onClose={onCancel}
    />
  )
}

export default ByPassEditorModal
