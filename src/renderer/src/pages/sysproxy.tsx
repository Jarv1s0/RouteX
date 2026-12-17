import { Button, Input, Tab, Tabs } from '@heroui/react'
import BasePage, { FLOATING_ACTION_BUTTON_CLASS } from '@renderer/components/base/base-page'
import HelpTooltip from '@renderer/components/base/help-tooltip'
import SettingCard from '@renderer/components/base/base-setting-card'
import SettingItem from '@renderer/components/base/base-setting-item'
import PacEditorModal from '@renderer/components/sysproxy/pac-editor-modal'
import { useAppConfig } from '@renderer/hooks/use-app-config'
import { platform } from '@renderer/utils/init'
import { triggerSysProxy } from '@renderer/api/mihomo'
import React, { Key, useEffect, useMemo, useState } from 'react'
import ByPassEditorModal from '@renderer/components/sysproxy/bypass-editor-modal'
import { CARD_STYLES } from '@renderer/utils/card-styles'
import { notifyError } from '@renderer/utils/notify'
import { isValidProxyHost } from '@renderer/utils/validate'
import { useI18n } from '@renderer/i18n'
import { DEFAULT_PAC_SCRIPT, getDefaultSysproxyBypass } from '../../../shared/defaults/sysproxy'

import AppSwitch from '@renderer/components/base/app-switch'

const Sysproxy: React.FC = () => {
  const { t } = useI18n()
  const defaultPacScript = DEFAULT_PAC_SCRIPT
  const defaultBypass = useMemo(() => getDefaultSysproxyBypass(platform), [])

  const { appConfig, patchAppConfig } = useAppConfig()
  const { sysProxy, onlyActiveDevice = false } =
    appConfig || ({ sysProxy: { enable: false } } as AppConfig)
  const [changed, setChanged] = useState(false)
  const [values, originSetValues] = useState({
    enable: sysProxy.enable,
    host: sysProxy.host ?? '',
    bypass: sysProxy.bypass ?? defaultBypass,
    mode: sysProxy.mode ?? 'manual',
    pacScript: sysProxy.pacScript ?? defaultPacScript,
    settingMode: sysProxy.settingMode ?? 'exec'
  })
  useEffect(() => {
    originSetValues((prev) =>
      changed
        ? { ...prev, enable: sysProxy.enable }
        : {
            enable: sysProxy.enable,
            host: sysProxy.host ?? '',
            bypass: sysProxy.bypass ?? defaultBypass,
            mode: sysProxy.mode ?? 'manual',
            pacScript: sysProxy.pacScript ?? defaultPacScript,
            settingMode: sysProxy.settingMode ?? 'exec'
          }
    )
  }, [
    changed,
    defaultBypass,
    defaultPacScript,
    sysProxy.bypass,
    sysProxy.enable,
    sysProxy.host,
    sysProxy.mode,
    sysProxy.pacScript,
    sysProxy.settingMode
  ])
  const [openEditor, setOpenEditor] = useState(false)
  const [openPacEditor, setOpenPacEditor] = useState(false)

  const setValues = (v: typeof values): void => {
    originSetValues(v)
    setChanged(true)
  }
  const onSave = async (): Promise<void> => {
    try {
      const trimmedHost = values.host.trim()
      const hostCheck = isValidProxyHost(trimmedHost)
      if (!hostCheck.ok) {
        notifyError(hostCheck.error || t('sysproxy.invalidHost'))
        return
      }
      if (values.mode === 'auto' && !values.pacScript.trim()) {
        notifyError(t('sysproxy.pacRequired'))
        return
      }

      const nextValues = { ...values, host: trimmedHost }
      originSetValues(nextValues)
      await patchAppConfig({ sysProxy: nextValues })
      setChanged(false)
      if (nextValues.enable) {
        try {
          await triggerSysProxy(nextValues.enable, onlyActiveDevice)
        } catch (e) {
          notifyError(e)
          await patchAppConfig({ sysProxy: { enable: false } })
        }
      }
    } catch (error) {
      notifyError(error)
    }
  }

  return (
    <BasePage
      title={t('page.sysproxy.title')}
      footer={
        changed && (
          <Button
            color="primary"
            className={FLOATING_ACTION_BUTTON_CLASS}
            size="sm"
            onPress={onSave}
          >
            {t('common.save')}
          </Button>
        )
      }
    >
      {openPacEditor && (
        <PacEditorModal
          script={values.pacScript || defaultPacScript}
          onCancel={() => setOpenPacEditor(false)}
          onConfirm={(script: string) => {
            setValues({ ...values, pacScript: script })
            setOpenPacEditor(false)
          }}
        />
      )}
      {openEditor && (
        <ByPassEditorModal
          bypass={values.bypass}
          onCancel={() => setOpenEditor(false)}
          onConfirm={async (list: string[]) => {
            setOpenEditor(false)
            setValues({
              ...values,
              bypass: list
            })
          }}
        />
      )}
      <div className="p-2">
        <SettingCard className="sysproxy-settings">
          <SettingItem title={t('sysproxy.host')} divider>
            <Input
              size="sm"
              className="w-[50%]"
              classNames={CARD_STYLES.SETTING_INPUT}
              value={values.host}
              placeholder={t('sysproxy.hostPlaceholder')}
              onValueChange={(v) => {
                setValues({ ...values, host: v })
              }}
            />
          </SettingItem>
          <SettingItem title={t('sysproxy.mode')} divider>
            <Tabs
              classNames={CARD_STYLES.GLASS_TABS}
              selectedKey={values.mode}
              onSelectionChange={(key: Key) => setValues({ ...values, mode: key as SysProxyMode })}
            >
              <Tab key="manual" title={t('sysproxy.manual')} />
              <Tab key="auto" title="PAC" />
            </Tabs>
          </SettingItem>
          {platform === 'win32' && (
            <SettingItem title={t('sysproxy.uwpTools')} divider>
              <Button size="sm" isDisabled>
                {t('uwp.toolUnavailable')}
              </Button>
            </SettingItem>
          )}
          {platform == 'darwin' && (
            <>
              <SettingItem title={t('sysproxy.settingMode')} divider>
                <Tabs
                  classNames={CARD_STYLES.GLASS_TABS}
                  selectedKey={values.settingMode}
                  onSelectionChange={(key) => {
                    setValues({ ...values, settingMode: key as 'exec' | 'service' })
                  }}
                >
                  <Tab key="exec" title={t('settings.autoDns.exec')} />
                  <Tab key="service" title={t('settings.autoDns.service')} />
                </Tabs>
              </SettingItem>
              <SettingItem
                title={t('sysproxy.onlyActiveDevice')}
                actions={<HelpTooltip content={t('sysproxy.onlyActiveDeviceHelp')} />}
                divider
              >
                <AppSwitch
                  size="sm"
                  isSelected={onlyActiveDevice}
                  isDisabled={!values.settingMode || values.settingMode !== 'service'}
                  onValueChange={(v) => {
                    patchAppConfig({ onlyActiveDevice: v }).catch((error) => notifyError(error))
                  }}
                />
              </SettingItem>
            </>
          )}
          {values.mode === 'auto' && (
            <SettingItem title={t('sysproxy.mode')}>
              <Button size="sm" onPress={() => setOpenPacEditor(true)}>
                {t('sysproxy.editPac')}
              </Button>
            </SettingItem>
          )}
          {values.mode === 'manual' && (
            <SettingItem title={t('sysproxy.bypass')}>
              <Button
                size="sm"
                onPress={async () => {
                  setOpenEditor(true)
                }}
              >
                {t('common.edit')}
              </Button>
            </SettingItem>
          )}
        </SettingCard>
      </div>
    </BasePage>
  )
}

export default Sysproxy
