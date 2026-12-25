import React, { useState } from 'react'
import SettingCard from '../base/base-setting-card'
import SettingItem from '../base/base-setting-item'
import { Button } from '@heroui/react'
import { useAppConfig } from '@renderer/hooks/use-app-config'
import { applyConfigChange } from '@renderer/utils/core-restart'
import EditableList from '../base/base-list-editor'
import { platform } from '@renderer/utils/init'
import { useI18n } from '@renderer/i18n'
import { emitMihomoCoreChanged } from '@renderer/utils/mihomo-core-events'
import { CARD_STYLES } from '@renderer/utils/card-styles'
import { areStringArraysEqual } from '@renderer/utils/array'
import { notifyError } from '@renderer/utils/notify'

import AppSwitch from '@renderer/components/base/app-switch'
import { SubListPanel, SubPanel } from '@renderer/components/base/sub-panel'
const EnvSetting: React.FC = () => {
  const { t } = useI18n()
  const { appConfig } = useAppConfig()
  const {
    disableLoopbackDetector,
    disableEmbedCA,
    disableSystemCA,
    disableNftables,
    safePaths = []
  } = appConfig || {}
  const handleConfigChangeWithRestart = async (key: string, value: unknown): Promise<void> => {
    try {
      await applyConfigChange({ app: { [key]: value }, restart: true })
    } catch (e) {
      notifyError(e)
    } finally {
      emitMihomoCoreChanged()
    }
  }
  const [safePathsInput, setSafePathsInput] = useState(safePaths)

  return (
    <SettingCard title={t('mihomo.env')} collapsible>
      <SettingItem title={t('mihomo.disableSystemCA')} divider>
        <AppSwitch
          size="sm"
          isSelected={disableSystemCA}
          onValueChange={(v) => {
            handleConfigChangeWithRestart('disableSystemCA', v)
          }}
        />
      </SettingItem>
      <SettingItem title={t('mihomo.disableEmbedCA')} divider>
        <AppSwitch
          size="sm"
          isSelected={disableEmbedCA}
          onValueChange={(v) => {
            handleConfigChangeWithRestart('disableEmbedCA', v)
          }}
        />
      </SettingItem>
      <SettingItem title={t('mihomo.disableLoopbackDetector')} divider>
        <AppSwitch
          size="sm"
          isSelected={disableLoopbackDetector}
          onValueChange={(v) => {
            handleConfigChangeWithRestart('disableLoopbackDetector', v)
          }}
        />
      </SettingItem>
      {platform == 'linux' && (
        <SettingItem title={t('mihomo.disableNftables')} divider>
          <AppSwitch
            size="sm"
            isSelected={disableNftables}
            onValueChange={(v) => {
              handleConfigChangeWithRestart('disableNftables', v)
            }}
          />
        </SettingItem>
      )}
      <SettingItem title={t('mihomo.safePaths')}>
        <AppSwitch
          size="sm"
          isSelected={safePathsInput.length > 0}
          onValueChange={(v) => {
            if (!v) {
              setSafePathsInput([])
              handleConfigChangeWithRestart('safePaths', [])
            }
          }}
        />
      </SettingItem>
      {safePathsInput.length > 0 && (
        <SubPanel className="p-1" contentClassName="text-sm">
          <SettingItem title={t('mihomo.safePathList')}>
            {!areStringArraysEqual(safePathsInput, safePaths) && (
              <Button
                size="sm"
                color="primary"
                radius="full"
                onPress={() => {
                  handleConfigChangeWithRestart('safePaths', safePathsInput)
                }}
              >
                {t('common.confirm')}
              </Button>
            )}
          </SettingItem>
          <SubListPanel indent>
            <EditableList
              items={safePathsInput}
              onChange={(items) => setSafePathsInput(items as string[])}
              divider={false}
              inputClassNames={CARD_STYLES.SETTING_INPUT}
            />
          </SubListPanel>
        </SubPanel>
      )}
    </SettingCard>
  )
}

export default EnvSetting
