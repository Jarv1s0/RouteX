import React, { useCallback, useState } from 'react'
import BaseEditorModal from '@renderer/components/base/base-editor-modal'
import { useI18n } from '@renderer/i18n'
import { getRuntimeConfigStr } from '@renderer/utils/mihomo-ipc'
import { getOverrideProfileStr } from '@renderer/utils/override-ipc'
import { getRawProfileStr } from '@renderer/utils/profile-ipc'

interface Props {
  onClose: () => void
}

const ConfigViewer: React.FC<Props> = ({ onClose }) => {
  const { t } = useI18n()
  const [rawProfile, setRawProfile] = useState('')
  const [overrideConfig, setOverrideConfig] = useState('')

  const loadContent = useCallback(async () => {
    const [runtime, raw, override] = await Promise.all([
      getRuntimeConfigStr(),
      getRawProfileStr(),
      getOverrideProfileStr()
    ])
    setRawProfile(raw)
    setOverrideConfig(override)
    return runtime
  }, [])

  return (
    <BaseEditorModal
      title={t('configViewer.title')}
      language="yaml"
      loadContent={loadContent}
      readOnly
      enableDiff
      diffModifiedLabel={t('configViewer.diffModified')}
      diffSources={[
        {
          key: 'raw',
          label: t('configViewer.rawProfile'),
          value: rawProfile,
          originalLabel: t('configViewer.diffOriginal', { source: t('configViewer.rawProfile') })
        },
        {
          key: 'override',
          label: t('configViewer.overrideText'),
          value: overrideConfig,
          originalLabel: t('configViewer.diffOriginal', { source: t('configViewer.overrideText') })
        }
      ]}
      onClose={onClose}
    />
  )
}

export default ConfigViewer
