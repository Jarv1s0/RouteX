import { Input, Tab, Tabs } from '@heroui/react'
import AppSwitch from '@renderer/components/base/app-switch'
import SettingCard from '@renderer/components/base/base-setting-card'
import SettingItem from '@renderer/components/base/base-setting-item'
import SettingButton from '@renderer/components/base/setting-button'
import YamlListEditorModal from '@renderer/components/base/yaml-list-editor-modal'
import { useAppConfig } from '@renderer/hooks/use-app-config'
import { useControledMihomoConfig } from '@renderer/hooks/use-controled-mihomo-config'
import { useI18n } from '@renderer/i18n'
import { restartCore, setupFirewall } from '@renderer/api/mihomo'
import { CARD_STYLES } from '@renderer/utils/card-styles'
import { applyConfigChange } from '@renderer/utils/core-restart'
import { platform } from '@renderer/utils/init'
import { notifyError, notifySuccess } from '@renderer/utils/notify'
import { DEFAULT_AUTO_SET_DNS_MODE } from '@shared/defaults/app'
import { createDefaultControledMihomoConfig } from '@shared/defaults/runtime'
import React, { Key, useEffect, useMemo, useRef, useState } from 'react'

export interface TunEditorValues {
  device: string | undefined
  stack: TunStack
  autoRoute: boolean
  autoRedirect: boolean
  autoDetectInterface: boolean
  dnsHijack: string[]
  strictRoute: boolean
  routeExcludeAddress: string[]
  disableIcmpForwarding: boolean
  mtu: number
}

export interface TunSettingsEditorState {
  values: TunEditorValues
  mtuInput: string
  autoSetDNSMode: 'none' | 'exec' | 'service'
  saving: boolean
  changed: boolean
  saveDisabled: boolean
  save: () => Promise<void>
  setValues: (next: TunEditorValues) => void
  onMtuInputChange: (value: string) => void
  patchAppConfig: (patch: Partial<AppConfig>) => Promise<void>
}

export function useTunSettingsEditor(): TunSettingsEditorState {
  const { t } = useI18n()
  const { controledMihomoConfig } = useControledMihomoConfig()
  const { appConfig, patchAppConfig } = useAppConfig()
  const { autoSetDNSMode = DEFAULT_AUTO_SET_DNS_MODE } = appConfig || {}
  const { tun } = controledMihomoConfig || {}
  const defaultTun = useMemo(() => createDefaultControledMihomoConfig(platform).tun, [])

  const initialValues = useMemo<TunEditorValues>(() => {
    const {
      device = defaultTun?.device,
      stack = defaultTun?.stack ?? 'mixed',
      'auto-route': autoRoute = defaultTun?.['auto-route'] ?? true,
      'auto-redirect': autoRedirect = defaultTun?.['auto-redirect'] ?? false,
      'auto-detect-interface': autoDetectInterface = defaultTun?.['auto-detect-interface'] ?? true,
      'dns-hijack': dnsHijack = defaultTun?.['dns-hijack'] ?? ['any:53'],
      'route-exclude-address': routeExcludeAddress = defaultTun?.['route-exclude-address'] ?? [],
      'strict-route': strictRoute = false,
      'disable-icmp-forwarding': disableIcmpForwarding = false,
      mtu = defaultTun?.mtu ?? 1500
    } = tun || {}

    return {
      device,
      stack,
      autoRoute,
      autoRedirect,
      autoDetectInterface,
      dnsHijack,
      strictRoute,
      routeExcludeAddress,
      disableIcmpForwarding,
      mtu
    }
  }, [defaultTun, tun])

  const [changed, setChanged] = useState(false)
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)
  const [valuesState, setValuesState] = useState<TunEditorValues>(initialValues)
  const [mtuInput, setMtuInput] = useState(() => String(initialValues.mtu))

  useEffect(() => {
    if (!changed && !savingRef.current) {
      setValuesState(initialValues)
      setMtuInput(String(initialValues.mtu))
    }
  }, [changed, initialValues])

  const setValues = (next: TunEditorValues): void => {
    if (savingRef.current) return
    setValuesState(next)
    setChanged(true)
  }

  const onMtuInputChange = (value: string): void => {
    if (savingRef.current) return
    setMtuInput(value)
    setChanged(true)
    const trimmed = value.trim()
    if (/^\d+$/.test(trimmed)) {
      setValuesState((prev) => ({ ...prev, mtu: Number.parseInt(trimmed, 10) }))
    }
  }

  const save = async (): Promise<void> => {
    if (savingRef.current) return
    const trimmedMtu = mtuInput.trim()
    const parsedMtu = /^\d+$/.test(trimmedMtu) ? Number.parseInt(trimmedMtu, 10) : Number.NaN
    if (!Number.isInteger(parsedMtu) || parsedMtu < 68 || parsedMtu > 65535) {
      notifyError(t('tun.invalidMtu'))
      return
    }

    savingRef.current = true
    setSaving(true)
    try {
      await applyConfigChange({
        core: {
          tun: {
            device: valuesState.device,
            stack: valuesState.stack,
            'auto-route': valuesState.autoRoute,
            'auto-redirect': valuesState.autoRedirect,
            'auto-detect-interface': valuesState.autoDetectInterface,
            'dns-hijack': valuesState.dnsHijack,
            'strict-route': valuesState.strictRoute,
            'route-exclude-address': valuesState.routeExcludeAddress,
            'disable-icmp-forwarding': valuesState.disableIcmpForwarding,
            mtu: parsedMtu
          }
        },
        restart: true
      })
      setChanged(false)
    } catch (error) {
      notifyError(error)
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  return {
    values: valuesState,
    mtuInput,
    autoSetDNSMode,
    saving,
    changed,
    saveDisabled: saving,
    save,
    setValues,
    onMtuInputChange,
    patchAppConfig
  }
}

export const TunSettingsFormFields: React.FC<{ editor: TunSettingsEditorState }> = ({ editor }) => {
  const { t } = useI18n()
  const { values, mtuInput, autoSetDNSMode, setValues, onMtuInputChange, patchAppConfig } = editor
  const [loading, setLoading] = useState(false)
  const [openExcludeEditor, setOpenExcludeEditor] = useState(false)

  return (
    <>
      {openExcludeEditor && (
        <YamlListEditorModal
          title={t('tun.editRouteExcludeAddressYaml')}
          rootKey="route-exclude-address"
          items={values.routeExcludeAddress}
          onCancel={() => setOpenExcludeEditor(false)}
          onConfirm={(list: string[]) => {
            setOpenExcludeEditor(false)
            setValues({
              ...values,
              routeExcludeAddress: list
            })
          }}
        />
      )}
      <SettingCard className="tun-settings">
      {platform === 'win32' && (
        <SettingItem title={t('tun.resetFirewall')} divider>
          <SettingButton
            isLoading={loading}
            onPress={async () => {
              setLoading(true)
              try {
                await setupFirewall()
                notifySuccess(t('tun.resetFirewallSuccess'))
                await restartCore()
              } catch (e) {
                notifyError(e, { title: t('tun.resetFirewallFailed') })
              } finally {
                setLoading(false)
              }
            }}
          >
            {t('tun.resetFirewall')}
          </SettingButton>
        </SettingItem>
      )}
      {platform === 'darwin' && (
        <SettingItem title={t('tun.autoSetSystemDns')} divider>
          <Tabs
            classNames={CARD_STYLES.GLASS_TABS}
            selectedKey={autoSetDNSMode}
            onSelectionChange={async (key: Key) => {
              try {
                await patchAppConfig({ autoSetDNSMode: key as 'none' | 'exec' | 'service' })
              } catch (error) {
                notifyError(error)
              }
            }}
          >
            <Tab key="none" title={t('settings.autoDns.none')} />
            <Tab key="exec" title={t('settings.autoDns.exec')} />
            <Tab key="service" title={t('settings.autoDns.service')} />
          </Tabs>
        </SettingItem>
      )}
      <SettingItem title={t('tun.stack')} divider>
        <Tabs
          classNames={CARD_STYLES.GLASS_TABS}
          selectedKey={values.stack}
          onSelectionChange={(key: Key) => setValues({ ...values, stack: key as TunStack })}
        >
          <Tab key="gvisor" title="gVisor" />
          <Tab key="mixed" title="Mixed" />
          <Tab key="mips" title="Mips" />
          <Tab key="system" title="System" />
        </Tabs>
      </SettingItem>
      {platform !== 'darwin' && (
        <>
          <SettingItem title={t('tun.device')} divider>
            <Input
              size="sm"
              className="w-[100px]"
              classNames={CARD_STYLES.SETTING_INPUT}
              value={values.device}
              onValueChange={(v) => {
                setValues({ ...values, device: v })
              }}
            />
          </SettingItem>
          <SettingItem title={t('tun.strictRoute')} divider>
            <AppSwitch
              size="sm"
              isSelected={values.strictRoute}
              onValueChange={(v) => {
                setValues({ ...values, strictRoute: v })
              }}
            />
          </SettingItem>
        </>
      )}
      <SettingItem title={t('tun.autoRoute')} divider>
        <AppSwitch
          size="sm"
          isSelected={values.autoRoute}
          onValueChange={(v) => {
            setValues({ ...values, autoRoute: v })
          }}
        />
      </SettingItem>
      {platform === 'linux' && (
        <SettingItem title={t('tun.autoRedirect')} divider>
          <AppSwitch
            size="sm"
            isSelected={values.autoRedirect}
            onValueChange={(v) => {
              setValues({ ...values, autoRedirect: v })
            }}
          />
        </SettingItem>
      )}
      <SettingItem title={t('tun.autoDetectInterface')} divider>
        <AppSwitch
          size="sm"
          isSelected={values.autoDetectInterface}
          onValueChange={(v) => {
            setValues({ ...values, autoDetectInterface: v })
          }}
        />
      </SettingItem>
      <SettingItem title={t('tun.icmpForwarding')} divider>
        <AppSwitch
          size="sm"
          isSelected={!values.disableIcmpForwarding}
          onValueChange={(v) => {
            setValues({ ...values, disableIcmpForwarding: !v })
          }}
        />
      </SettingItem>
      <SettingItem title="MTU" divider>
        <Input
          size="sm"
          type="number"
          className="w-[100px]"
          classNames={CARD_STYLES.SETTING_INPUT}
          value={mtuInput}
          onValueChange={onMtuInputChange}
        />
      </SettingItem>
      <SettingItem title={t('tun.dnsHijack')} divider>
        <Input
          size="sm"
          className="w-[50%]"
          classNames={CARD_STYLES.SETTING_INPUT}
          value={values.dnsHijack.join(',')}
          onValueChange={(v) => {
            const arr = v !== '' ? v.split(',') : []
            setValues({ ...values, dnsHijack: arr })
          }}
        />
      </SettingItem>
      <SettingItem title={t('tun.routeExcludeAddress')}>
        <SettingButton onPress={() => setOpenExcludeEditor(true)}>{t('common.edit')}</SettingButton>
      </SettingItem>
    </SettingCard>
    </>
  )
}
