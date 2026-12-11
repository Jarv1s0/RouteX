import { notifyError } from '@renderer/utils/notify'
import { applyConfigChange } from '@renderer/utils/core-restart'
import { useControledMihomoConfig } from '@renderer/hooks/use-controled-mihomo-config'
import { useAppConfig } from '@renderer/hooks/use-app-config'
import SettingCard from '../base/base-setting-card'
import SettingItem from '../base/base-setting-item'
import InterfaceSelect from '../base/interface-select'
import { startNetworkDetection, stopNetworkDetection } from '@renderer/api/mihomo'
import { Button, Input, Tab, Tabs, Tooltip } from '@heroui/react'
import { useState } from 'react'
import { CircleHelp } from 'lucide-react'
import EditableList from '../base/base-list-editor'
import { useI18n } from '@renderer/i18n'
import { CARD_STYLES } from '@renderer/utils/card-styles'
import { platform } from '@renderer/utils/init'
import {
  DEFAULT_KEEP_ALIVE_IDLE,
  DEFAULT_KEEP_ALIVE_INTERVAL,
  getDefaultTunDevice
} from '../../../../shared/defaults/runtime'

import AppSwitch from '@renderer/components/base/app-switch'
const AdvancedSetting: React.FC = () => {
  const { t } = useI18n()
  const { controledMihomoConfig } = useControledMihomoConfig()
  const { appConfig, patchAppConfig } = useAppConfig()
  const {
    'unified-delay': unifiedDelay,
    'tcp-concurrent': tcpConcurrent,
    'disable-keep-alive': disableKeepAlive = false,
    'find-process-mode': findProcessMode = 'always',
    'interface-name': interfaceName = '',

    'keep-alive-idle': idle = DEFAULT_KEEP_ALIVE_IDLE,
    'keep-alive-interval': interval = DEFAULT_KEEP_ALIVE_INTERVAL,
    profile = {},
    tun = {}
  } = controledMihomoConfig || {}
  const { 'store-selected': storeSelected, 'store-fake-ip': storeFakeIp } = profile
  const { device = getDefaultTunDevice(platform) } = tun

  const {
    networkDetection = false,
    networkDetectionBypass = ['VMware', 'vEthernet'],
    networkDetectionInterval = 10
  } = appConfig || {}

  const [idleInput, setIdleInput] = useState(idle)
  const [intervalInput, setIntervalInput] = useState(interval)
  const [bypass, setBypass] = useState(networkDetectionBypass)
  const [detectionInterval, setDetectionInterval] = useState(networkDetectionInterval)

  const onChangeNeedRestart = async (patch: Partial<MihomoConfig>): Promise<void> => {
    try {
      await applyConfigChange({ core: patch, restart: true })
    } catch (error) {
      notifyError(error)
    }
  }

  return (
    <SettingCard title={t('mihomo.advancedSettings')} collapsible>
      <SettingItem title={t('mihomo.findProcess')} divider>
        <Tabs
          size="sm"
          classNames={CARD_STYLES.COMPACT_TABS}
          selectedKey={findProcessMode}
          onSelectionChange={(key) => {
            onChangeNeedRestart({ 'find-process-mode': key as FindProcessMode })
          }}
        >
          <Tab key="strict" title={t('common.auto')}></Tab>
          <Tab key="off" title={t('common.disable')}></Tab>
          <Tab key="always" title={t('common.enable')}></Tab>
        </Tabs>
      </SettingItem>
      <SettingItem title={t('mihomo.storeSelected')} divider>
        <AppSwitch
          size="sm"
          isSelected={storeSelected}
          onValueChange={(v) => {
            onChangeNeedRestart({ profile: { 'store-selected': v } })
          }}
        />
      </SettingItem>
      <SettingItem title={t('mihomo.storeFakeIp')} divider>
        <AppSwitch
          size="sm"
          isSelected={storeFakeIp}
          onValueChange={(v) => {
            onChangeNeedRestart({ profile: { 'store-fake-ip': v } })
          }}
        />
      </SettingItem>
      <SettingItem
        title={t('mihomo.unifiedDelay')}
        actions={
          <Tooltip content={t('mihomo.unifiedDelayHelp')}>
            <Button isIconOnly size="sm" variant="light">
              <CircleHelp className="text-lg" />
            </Button>
          </Tooltip>
        }
        divider
      >
        <AppSwitch
          size="sm"
          isSelected={unifiedDelay}
          onValueChange={(v) => {
            onChangeNeedRestart({ 'unified-delay': v })
          }}
        />
      </SettingItem>
      <SettingItem
        title={t('mihomo.tcpConcurrent')}
        actions={
          <Tooltip content={t('mihomo.tcpConcurrentHelp')}>
            <Button isIconOnly size="sm" variant="light">
              <CircleHelp className="text-lg" />
            </Button>
          </Tooltip>
        }
        divider
      >
        <AppSwitch
          size="sm"
          isSelected={tcpConcurrent}
          onValueChange={(v) => {
            onChangeNeedRestart({ 'tcp-concurrent': v })
          }}
        />
      </SettingItem>
      <SettingItem title={t('mihomo.keepAlive')} divider>
        <AppSwitch
          size="sm"
          isSelected={!disableKeepAlive}
          onValueChange={(v) => {
            onChangeNeedRestart({ 'disable-keep-alive': !v })
          }}
        />
      </SettingItem>
      {!disableKeepAlive && (
        <div className={`text-sm text-foreground/85 ${CARD_STYLES.SUB_PANEL} p-3 mt-2 mb-4`}>
          <div className="ml-4 text-sm">
            <SettingItem title={t('mihomo.keepAliveInterval')}>
              <div className="flex items-center">
                {intervalInput !== interval && (
                  <Button
                    size="sm"
                    color="primary"
                    radius="full"
                    className="mr-2"
                    onPress={async () => {
                      await onChangeNeedRestart({ 'keep-alive-interval': intervalInput })
                    }}
                  >
                    {t('common.confirm')}
                  </Button>
                )}
                <Input
                  size="sm"
                  type="number"
                  className="w-[100px]"
                  classNames={CARD_STYLES.SETTING_NUMBER_INPUT}
                  value={intervalInput.toString()}
                  min={0}
                  onValueChange={(v) => {
                    setIntervalInput(parseInt(v) || 0)
                  }}
                />
              </div>
            </SettingItem>
            <SettingItem title={t('mihomo.keepAliveIdle')}>
              <div className="flex items-center">
                {idleInput !== idle && (
                  <Button
                    size="sm"
                    color="primary"
                    radius="full"
                    className="mr-2"
                    onPress={async () => {
                      await onChangeNeedRestart({ 'keep-alive-idle': idleInput })
                    }}
                  >
                    {t('common.confirm')}
                  </Button>
                )}
                <Input
                  size="sm"
                  type="number"
                  className="w-[100px]"
                  classNames={CARD_STYLES.SETTING_NUMBER_INPUT}
                  value={idleInput.toString()}
                  min={0}
                  onValueChange={(v) => {
                    setIdleInput(parseInt(v) || 0)
                  }}
                />
              </div>
            </SettingItem>
          </div>
        </div>
      )}
      <SettingItem
        title={t('mihomo.stopCoreWhenOffline')}
        actions={
          <Tooltip content={t('mihomo.stopCoreWhenOfflineHelp')}>
            <Button isIconOnly size="sm" variant="light">
              <CircleHelp className="text-lg" />
            </Button>
          </Tooltip>
        }
        divider
      >
        <AppSwitch
          size="sm"
          isSelected={networkDetection}
          onValueChange={(v) => {
            patchAppConfig({ networkDetection: v }).catch((error) => notifyError(error))
            if (v) {
              startNetworkDetection()
            } else {
              stopNetworkDetection()
            }
          }}
        />
      </SettingItem>
      {networkDetection && (
        <div className={`text-sm text-foreground/85 ${CARD_STYLES.SUB_PANEL} p-3 mt-2 mb-4`}>
          <div className="ml-4 text-sm">
            <SettingItem title={t('mihomo.networkDetectionInterval')}>
              <div className="flex items-center">
                {detectionInterval !== networkDetectionInterval && (
                  <Button
                    size="sm"
                    color="primary"
                    radius="full"
                    className="mr-2"
                    onPress={async () => {
                      try {
                        await patchAppConfig({ networkDetectionInterval: detectionInterval })
                        await startNetworkDetection()
                      } catch (error) {
                        notifyError(error)
                      }
                    }}
                  >
                    {t('common.confirm')}
                  </Button>
                )}
                <Input
                  size="sm"
                  type="number"
                  className="w-[100px]"
                  classNames={CARD_STYLES.SETTING_NUMBER_INPUT}
                  endContent={t('common.seconds')}
                  value={detectionInterval.toString()}
                  min={1}
                  onValueChange={(v) => {
                    setDetectionInterval(parseInt(v))
                  }}
                />
              </div>
            </SettingItem>
            <SettingItem title={t('mihomo.networkDetectionBypass')}>
              {bypass.length != networkDetectionBypass.length && (
                <Button
                  size="sm"
                  color="primary"
                  radius="full"
                  onPress={async () => {
                    try {
                      await patchAppConfig({ networkDetectionBypass: bypass })
                      await startNetworkDetection()
                    } catch (error) {
                      notifyError(error)
                    }
                  }}
                >
                  {t('common.confirm')}
                </Button>
              )}
            </SettingItem>
            <div className={`text-xs text-foreground/75 ${CARD_STYLES.SUB_LIST_PANEL} p-2 mt-1`}>
              <div className="ml-6">
                <EditableList
                  items={bypass}
                  onChange={(list) => setBypass(list as string[])}
                  inputClassNames={CARD_STYLES.SETTING_INPUT}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      <SettingItem title={t('mihomo.outboundInterface')}>
        <InterfaceSelect
          value={interfaceName}
          exclude={[device, 'lo'].filter((item): item is string => Boolean(item))}
          onChange={(iface) => onChangeNeedRestart({ 'interface-name': iface })}
        />
      </SettingItem>
    </SettingCard>
  )
}

export default AdvancedSetting
