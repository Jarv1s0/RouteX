import React, { useMemo } from 'react'
import * as yaml from 'yaml'
import BaseEditorModal from '@renderer/components/base/base-editor-modal'
import { useI18n } from '@renderer/i18n'
import { notifyError } from '@renderer/utils/notify'

interface Props {
  title: string
  rootKey: string
  items: string[]
  onCancel: () => void
  onConfirm: (items: string[]) => void
}

const YamlListEditorModal: React.FC<Props> = ({ title, rootKey, items, onCancel, onConfirm }) => {
  const { t } = useI18n()
  const initialValue = useMemo(() => yaml.stringify({ [rootKey]: items }), [items, rootKey])

  const handleSave = (value: string): boolean => {
    try {
      const parsed: unknown = yaml.parse(value)
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        notifyError(t('sysproxy.yamlFormatError'))
        return false
      }

      const rawList = (parsed as Record<string, unknown>)[rootKey]
      if (rawList === null) {
        onConfirm([])
        return true
      }

      if (
        Array.isArray(rawList) &&
        rawList.every((item): item is string => typeof item === 'string' && item.trim().length > 0)
      ) {
        onConfirm(rawList.map((item) => item.trim()))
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
      title={title}
      language="yaml"
      initialValue={initialValue}
      confirmText={t('common.confirm')}
      onSave={handleSave}
      onClose={onCancel}
    />
  )
}

export default YamlListEditorModal
