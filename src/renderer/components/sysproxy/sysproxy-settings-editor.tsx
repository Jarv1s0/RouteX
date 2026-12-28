import { Input, Tab, Tabs } from '@heroui/react'
import AppSwitch from '@renderer/components/base/app-switch'
import SettingCard from '@renderer/components/base/base-setting-card'
import SettingItem from '@renderer/components/base/base-setting-item'
import SettingButton from '@renderer/components/base/setting-button'
import HelpTooltip from '@renderer/components/base/help-tooltip'
import YamlListEditorModal from '@renderer/components/base/yaml-list-editor-modal'
import PacEditorModal from '@renderer/components/sysproxy/pac-editor-modal'
import { useAppConfig } from '@renderer/hooks/use-app-config'
import { useI18n } from '@renderer/i18n'
import { triggerSysProxy } from '@renderer/api/mihomo'
import { CARD_STYLES } from '@renderer/utils/card-styles'
import { platform } from '@renderer/utils/init'
import { notifyError } from '@renderer/utils/notify'
import { isValidProxyHost } from '@renderer/utils/validate'
import { DEFAULT_PAC_SCRIPT, getDefaultSysproxyBypass } from '@shared/defaults/sysproxy'
import React, { Key, useEffect, useMemo, useRef, useState } from 'react'

export interface SysproxyEditorValues {
  enable: boolean
  host: string
  bypass: string[]
  mode: SysProxyMode
  pacScript: string
  settingMode: 'exec' | 'service'
}

export interface SysproxySettingsEditorState {
  values: SysproxyEditorValues
  onlyActiveDevice: boolean
  defaultPacScript: string
  saving: boolean
  changed: boolean
  saveDisabled: boolean
  save: () => Promise<void>
  setValues: (next: SysproxyEditorValues) => void
  patchAppConfig: (patch: Partial<AppConfig>) => Promise<void>
}

export function useSysproxySettingsEditor(): SysproxySettingsEditorState {
  const { t } = useI18n()
  const defaultPacScript = DEFAULT_PAC_SCRIPT
  const defaultBypass = useMemo(() => getDefaultSysproxyBypass(platform), [])
  const { appConfig, patchAppConfig } = useAppConfig()
  const { sysProxy, onlyActiveDevice = false } =
    appConfig || ({ sysProxy: { enable: false } } as AppConfig)

  const [changed, setChanged] = useState(false)
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)
  const [valuesState, setValuesState] = useState<SysproxyEditorValues>({
    enable: sysProxy.enable,
    host: sysProxy.host ?? '',
    bypass: sysProxy.bypass ?? defaultBypass,
    mode: sysProxy.mode ?? 'manual',
    pacScript: sysProxy.pacScript ?? defaultPacScript,
    settingMode: sysProxy.settingMode ?? 'exec'
  })

  useEffect(() => {
    if (savingRef.current) return
    setValuesState((prev) =>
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

  const setValues = (next: SysproxyEditorValues): void => {
    if (savingRef.current) return
    setValuesState(next)
    setChanged(true)
  }

  const save = async (): Promise<void> => {
    if (savingRef.current) return
    const trimmedHost = valuesState.host.trim()
    const hostCheck = isValidProxyHost(trimmedHost)
    if (!hostCheck.ok) {
      notifyError(hostCheck.error || t('sysproxy.invalidHost'))
      return
    }
    if (valuesState.mode === 'auto' && !valuesState.pacScript.trim()) {
      notifyError(t('sysproxy.pacRequired'))
      return
    }

    savingRef.current = true
    setSaving(true)
    try {
      const nextValues = { ...valuesState, host: trimmedHost }
      setValuesState(nextValues)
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
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  return {
    values: valuesState,
    onlyActiveDevice,
    defaultPacScript,
    saving,
    changed,
    saveDisabled: saving,
    save,
    setValues,
    patchAppConfig
  }
}

export const SysproxySettingsFormFields: React.FC<{ editor: SysproxySettingsEditorState }> = ({
  editor
}) => {
  const { t } = useI18n()
  const { values, setValues, onlyActiveDevice, defaultPacScript, patchAppConfig } = editor
  const [openEditor, setOpenEditor] = useState(false)
  const [openPacEditor, setOpenPacEditor] = useState(false)

  return (
    <>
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
        <YamlListEditorModal
          title={t('sysproxy.editBypassYaml')}
          rootKey="bypass"
          items={values.bypass}
          onCancel={() => setOpenEditor(false)}
          onConfirm={(list: string[]) => {
            setOpenEditor(false)
            setValues({
              ...values,
              bypass: list
            })
          }}
        />
      )}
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
          <SettingItem title={t('sysproxy.pacScript')}>
            <SettingButton onPress={() => setOpenPacEditor(true)}>
              {t('sysproxy.editPac')}
            </SettingButton>
          </SettingItem>
        )}
        {values.mode === 'manual' && (
          <SettingItem title={t('sysproxy.bypass')}>
            <SettingButton
              onPress={() => {
                setOpenEditor(true)
              }}
            >
              {t('common.edit')}
            </SettingButton>
          </SettingItem>
        )}
      </SettingCard>
    </>
  )
}
