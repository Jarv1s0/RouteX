import { applyConfigChange } from '@renderer/utils/core-restart'
import { Button, Input, Tab, Tabs } from '@heroui/react'
import BasePage, { FLOATING_ACTION_BUTTON_CLASS } from '@renderer/components/base/base-page'
import SettingCard from '@renderer/components/base/base-setting-card'
import SettingItem from '@renderer/components/base/base-setting-item'
import EditableList from '@renderer/components/base/base-list-editor'
import { useControledMihomoConfig } from '@renderer/hooks/use-controled-mihomo-config'
import { restartCore, setupFirewall } from '@renderer/api/mihomo'
import { platform } from '@renderer/utils/init'
import React, { Key, useEffect, useState } from 'react'
import { useAppConfig } from '@renderer/hooks/use-app-config'
import { CARD_STYLES } from '@renderer/utils/card-styles'
import { notifyError, notifySuccess } from '@renderer/utils/notify'
import { useI18n } from '@renderer/i18n'
import { DEFAULT_AUTO_SET_DNS_MODE } from '../../../shared/defaults/app'
import { createDefaultControledMihomoConfig } from '../../../shared/defaults/runtime'

import AppSwitch from '@renderer/components/base/app-switch'
const Tun: React.FC = () => {
  const { t } = useI18n()
  const { controledMihomoConfig } = useControledMihomoConfig()
  const { appConfig, patchAppConfig } = useAppConfig()
  const { autoSetDNSMode = DEFAULT_AUTO_SET_DNS_MODE } = appConfig || {}
  const { tun } = controledMihomoConfig || {}
  const defaultTun = createDefaultControledMihomoConfig(platform).tun
  const [loading, setLoading] = useState(false)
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
  const [changed, setChanged] = useState(false)
  const [values, originSetValues] = useState({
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
  })
  const [mtuInput, setMtuInput] = useState(() => String(mtu))

  useEffect(() => {
    if (!changed) {
      setMtuInput(String(mtu))
    }
  }, [changed, mtu])

  const setValues = (v: typeof values): void => {
    originSetValues(v)
    setChanged(true)
  }

  const onSave = async (patch: Partial<MihomoConfig>): Promise<void> => {
    const trimmedMtu = mtuInput.trim()
    const parsedMtu = /^\d+$/.test(trimmedMtu) ? Number.parseInt(trimmedMtu, 10) : Number.NaN
    if (!Number.isInteger(parsedMtu) || parsedMtu < 68 || parsedMtu > 65535) {
      notifyError(t('tun.invalidMtu'))
      return
    }
    try {
      const nextPatch: Partial<MihomoConfig> = patch.tun
        ? { ...patch, tun: { ...patch.tun, mtu: parsedMtu } }
        : patch
      await applyConfigChange({ core: nextPatch, restart: true })
      setChanged(false)
    } catch (error) {
      notifyError(error)
    }
  }

  return (
    <>
      <BasePage
        title={t('page.tun.title')}
        footer={
          changed && (
            <Button
              size="sm"
              className={FLOATING_ACTION_BUTTON_CLASS}
              color="primary"
              onPress={() =>
                onSave({
                  tun: {
                    device: values.device,
                    stack: values.stack,
                    'auto-route': values.autoRoute,
                    'auto-redirect': values.autoRedirect,
                    'auto-detect-interface': values.autoDetectInterface,
                    'dns-hijack': values.dnsHijack,
                    'strict-route': values.strictRoute,
                    'route-exclude-address': values.routeExcludeAddress,
                    'disable-icmp-forwarding': values.disableIcmpForwarding,
                    mtu: values.mtu
                  }
                })
              }
            >
              {t('common.save')}
            </Button>
          )
        }
      >
        <div className="p-2">
          <SettingCard className="tun-settings">
            {platform === 'win32' && (
              <SettingItem title={t('tun.resetFirewall')} divider>
                <Button
                  size="sm"
                  color="primary"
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
                </Button>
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
                onValueChange={(v) => {
                  setMtuInput(v)
                  setChanged(true)
                  const trimmed = v.trim()
                  if (/^\d+$/.test(trimmed)) {
                    originSetValues((prev) => ({ ...prev, mtu: Number.parseInt(trimmed, 10) }))
                  }
                }}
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
            <EditableList
              title={t('tun.routeExcludeAddress')}
              items={values.routeExcludeAddress}
              placeholder={t('tun.routeExcludeAddressPlaceholder')}
              onChange={(list) => setValues({ ...values, routeExcludeAddress: list as string[] })}
              divider={false}
              inputClassNames={CARD_STYLES.SETTING_INPUT}
            />
          </SettingCard>
        </div>
      </BasePage>
    </>
  )
}

export default Tun
