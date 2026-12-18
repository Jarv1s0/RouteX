import { notifyError } from '@renderer/utils/notify'
import { applyConfigChange } from '@renderer/utils/core-restart'
import React, { useEffect, useRef, useState } from 'react'
import SettingCard from '../base/base-setting-card'
import SettingItem from '../base/base-setting-item'
import EditableList from '../base/base-list-editor'

import { useControledMihomoConfig } from '@renderer/hooks/use-controled-mihomo-config'
import { triggerSysProxy } from '@renderer/api/mihomo'
import { useAppConfig } from '@renderer/hooks/use-app-config'
import { platform } from '@renderer/utils/init'
import { Button, Input } from '@heroui/react'

import { Network } from 'lucide-react'
import InterfaceModal from '@renderer/components/mihomo/interface-modal'
import { useI18n } from '@renderer/i18n'

import AppSwitch from '@renderer/components/base/app-switch'
import { SubListPanel, SubPanel } from '@renderer/components/base/sub-panel'
import { areStringArraysEqual } from '@renderer/utils/array'
import { CARD_STYLES } from '@renderer/utils/card-styles'
import { createDefaultControledMihomoConfig, DEFAULT_MIXED_PORT } from '../../../../shared/defaults/runtime'

function clampPort(raw: string): number {
  const parsed = parseInt(raw.trim(), 10)
  if (!Number.isFinite(parsed) || parsed < 0) return 0
  return Math.min(65535, parsed)
}

// 端口输入子组件，整合确认按钮和 Input
const PortInput: React.FC<{
  label: string
  value: number
  current: number
  hasConflict: boolean
  onSave: () => void
  onChange: (v: number) => void
  confirmText: string
  divider?: boolean
}> = ({ label, value, current, hasConflict, onSave, onChange, confirmText, divider = true }) => {
  const [draft, setDraft] = useState(() => value.toString())

  useEffect(() => {
    setDraft(value.toString())
  }, [value])

  return (
    <SettingItem title={label} divider={divider}>
      <div className="flex items-center gap-2">
        {value !== current && (
          <Button size="sm" color="primary" radius="full" isDisabled={hasConflict} onPress={onSave}>
            {confirmText}
          </Button>
        )}
        <Input
          size="sm"
          type="number"
          aria-label={label}
          className="w-[100px]"
          classNames={CARD_STYLES.SETTING_INPUT}
          value={draft}
          max={65535}
          min={0}
          onValueChange={(v) => {
            setDraft(v)
            if (/^\d+$/.test(v.trim())) {
              onChange(clampPort(v))
            }
          }}
          onBlur={() => {
            const normalized = clampPort(draft)
            setDraft(normalized.toString())
            onChange(normalized)
          }}
        />
      </div>
    </SettingItem>
  )
}

const PortSetting: React.FC = () => {
  const { t } = useI18n()
  const { appConfig } = useAppConfig()
  const { sysProxy, onlyActiveDevice = false } = appConfig || {}
  const { controledMihomoConfig } = useControledMihomoConfig()
  const defaultControlled = createDefaultControledMihomoConfig(platform)
  const {
    authentication = [],
    'skip-auth-prefixes': skipAuthPrefixes = defaultControlled['skip-auth-prefixes'] ?? ['127.0.0.1/32'],
    'allow-lan': allowLan,
    'lan-allowed-ips': lanAllowedIps = [],
    'lan-disallowed-ips': lanDisallowedIps = [],
    'mixed-port': mixedPort = DEFAULT_MIXED_PORT,
    'socks-port': socksPort = 0,
    port: httpPort = 0,
    'redir-port': redirPort = 0,
    'tproxy-port': tproxyPort = 0
  } = controledMihomoConfig || {}

  const [mixedPortInput, setMixedPortInput] = useState(mixedPort)
  const [socksPortInput, setSocksPortInput] = useState(socksPort)
  const [httpPortInput, setHttpPortInput] = useState(httpPort)
  const [redirPortInput, setRedirPortInput] = useState(redirPort)
  const [tproxyPortInput, setTproxyPortInput] = useState(tproxyPort)
  const [lanAllowedIpsInput, setLanAllowedIpsInput] = useState(lanAllowedIps)
  const [lanDisallowedIpsInput, setLanDisallowedIpsInput] = useState(lanDisallowedIps)
  const [authenticationInput, setAuthenticationInput] = useState(authentication)
  const [skipAuthPrefixesInput, setSkipAuthPrefixesInput] = useState(skipAuthPrefixes)
  const [lanOpen, setLanOpen] = useState(false)
  const previousConfigRef = useRef(controledMihomoConfig)

  useEffect(() => {
    const previous = previousConfigRef.current
    previousConfigRef.current = controledMihomoConfig
    // A configuration refresh after saving one field must preserve the other drafts.
    if (previous?.['mixed-port'] !== controledMihomoConfig?.['mixed-port']) {
      setMixedPortInput(controledMihomoConfig?.['mixed-port'] ?? DEFAULT_MIXED_PORT)
    }
    if (previous?.['socks-port'] !== controledMihomoConfig?.['socks-port']) {
      setSocksPortInput(controledMihomoConfig?.['socks-port'] ?? 0)
    }
    if (previous?.port !== controledMihomoConfig?.port) {
      setHttpPortInput(controledMihomoConfig?.port ?? 0)
    }
    if (previous?.['redir-port'] !== controledMihomoConfig?.['redir-port']) {
      setRedirPortInput(controledMihomoConfig?.['redir-port'] ?? 0)
    }
    if (previous?.['tproxy-port'] !== controledMihomoConfig?.['tproxy-port']) {
      setTproxyPortInput(controledMihomoConfig?.['tproxy-port'] ?? 0)
    }
    if (
      !areStringArraysEqual(
        previous?.['lan-allowed-ips'] ?? [],
        controledMihomoConfig?.['lan-allowed-ips'] ?? []
      )
    ) {
      setLanAllowedIpsInput(controledMihomoConfig?.['lan-allowed-ips'] ?? [])
    }
    if (
      !areStringArraysEqual(
        previous?.['lan-disallowed-ips'] ?? [],
        controledMihomoConfig?.['lan-disallowed-ips'] ?? []
      )
    ) {
      setLanDisallowedIpsInput(controledMihomoConfig?.['lan-disallowed-ips'] ?? [])
    }
    if (
      !areStringArraysEqual(
        previous?.authentication ?? [],
        controledMihomoConfig?.authentication ?? []
      )
    ) {
      setAuthenticationInput(controledMihomoConfig?.authentication ?? [])
    }
    if (
      !areStringArraysEqual(
        previous?.['skip-auth-prefixes'] ?? [],
        controledMihomoConfig?.['skip-auth-prefixes'] ?? []
      )
    ) {
      setSkipAuthPrefixesInput(
        controledMihomoConfig?.['skip-auth-prefixes'] ??
          createDefaultControledMihomoConfig(platform)['skip-auth-prefixes'] ?? ['127.0.0.1/32']
      )
    }
  }, [controledMihomoConfig])

  const parseAuth = (item: string): { part1: string; part2: string } => {
    const [user = '', pass = ''] = item.split(':')
    return { part1: user, part2: pass }
  }
  const formatAuth = (user: string, pass?: string): string => `${user}:${pass || ''}`
  const hasPortConflict = (): boolean => {
    const ports = [
      mixedPortInput,
      socksPortInput,
      httpPortInput,
      redirPortInput,
      tproxyPortInput
    ].filter((p) => p !== 0)
    return new Set(ports).size !== ports.length
  }

  const onChangeNeedRestart = async (patch: Partial<MihomoConfig>): Promise<void> => {
    try {
      await applyConfigChange({ core: patch, restart: true })
    } catch (error) {
      notifyError(error)
    }
  }

  return (
    <>
      {lanOpen && <InterfaceModal onClose={() => setLanOpen(false)} />}
      <SettingCard title={t('mihomo.portSettings')} collapsible>
        {/* ═══ 第一层：端口配置 ═══ */}
        <PortInput
          label={t('mihomo.mixedPort')}
          confirmText={t('common.confirm')}
          value={mixedPortInput}
          current={mixedPort}
          hasConflict={hasPortConflict()}
          onChange={setMixedPortInput}
          onSave={async () => {
            try {
              await applyConfigChange({ core: { 'mixed-port': mixedPortInput }, restart: true })
              if (sysProxy?.enable) await triggerSysProxy(true, onlyActiveDevice)
            } catch (error) {
              notifyError(error)
            }
          }}
        />
        <PortInput
          label={t('mihomo.socksPort')}
          confirmText={t('common.confirm')}
          value={socksPortInput}
          current={socksPort}
          hasConflict={hasPortConflict()}
          onChange={setSocksPortInput}
          onSave={() => onChangeNeedRestart({ 'socks-port': socksPortInput })}
        />
        <PortInput
          label={t('mihomo.httpPort')}
          confirmText={t('common.confirm')}
          value={httpPortInput}
          current={httpPort}
          hasConflict={hasPortConflict()}
          onChange={setHttpPortInput}
          onSave={() => onChangeNeedRestart({ port: httpPortInput })}
          divider
        />
        {platform !== 'win32' && (
          <PortInput
            label={t('mihomo.redirPort')}
            confirmText={t('common.confirm')}
            value={redirPortInput}
            current={redirPort}
            hasConflict={hasPortConflict()}
            onChange={setRedirPortInput}
            onSave={() => onChangeNeedRestart({ 'redir-port': redirPortInput })}
            divider={platform !== 'linux'}
          />
        )}
        {platform === 'linux' && (
          <PortInput
            label={t('mihomo.tproxyPort')}
            confirmText={t('common.confirm')}
            value={tproxyPortInput}
            current={tproxyPort}
            hasConflict={hasPortConflict()}
            onChange={setTproxyPortInput}
            onSave={() => onChangeNeedRestart({ 'tproxy-port': tproxyPortInput })}
            divider={false}
          />
        )}

        {/* ═══ 第二层：局域网连接 ═══ */}
        <SettingItem
          title={t('mihomo.allowLan')}
          actions={
            <Button
              size="sm"
              isIconOnly
              variant="light"
              aria-label={t('mihomo.networkInfo')}
              title={t('mihomo.networkInfo')}
              onPress={() => setLanOpen(true)}
            >
              <Network className="text-lg" />
            </Button>
          }
          divider={!allowLan}
        >
          <AppSwitch
            size="sm"
            isSelected={allowLan}
            onValueChange={(v) => onChangeNeedRestart({ 'allow-lan': v })}
          />
        </SettingItem>

        {allowLan && (
          <SubPanel>
            {/* 允许的 IP */}
            <SettingItem title={t('mihomo.lanAllowedIps')} divider>
              {!areStringArraysEqual(lanAllowedIpsInput, lanAllowedIps) && (
                <Button
                  size="sm"
                  color="primary"
                  radius="full"
                  onPress={() => onChangeNeedRestart({ 'lan-allowed-ips': lanAllowedIpsInput })}
                >
                  {t('common.confirm')}
                </Button>
              )}
            </SettingItem>
            <SubListPanel>
              <EditableList
                items={lanAllowedIpsInput}
                onChange={(items) => setLanAllowedIpsInput(items as string[])}
                placeholder={t('mihomo.ipRange')}
                divider={false}
                inputClassNames={CARD_STYLES.SETTING_INPUT}
              />
            </SubListPanel>

            {/* 禁止的 IP */}
            <SettingItem title={t('mihomo.lanDisallowedIps')}>
              {!areStringArraysEqual(lanDisallowedIpsInput, lanDisallowedIps) && (
                <Button
                  size="sm"
                  color="primary"
                  radius="full"
                  onPress={() =>
                    onChangeNeedRestart({ 'lan-disallowed-ips': lanDisallowedIpsInput })
                  }
                >
                  {t('common.confirm')}
                </Button>
              )}
            </SettingItem>
            <SubListPanel>
              <EditableList
                items={lanDisallowedIpsInput}
                onChange={(items) => setLanDisallowedIpsInput(items as string[])}
                placeholder={t('mihomo.ipRange')}
                divider={false}
                inputClassNames={CARD_STYLES.SETTING_INPUT}
              />
            </SubListPanel>
          </SubPanel>
        )}

        {/* ═══ 第三层：用户验证 ═══ */}
        <SettingItem title={t('mihomo.userAuth')}>
          <AppSwitch
            size="sm"
            isSelected={authenticationInput.length > 0}
            onValueChange={(v) => {
              if (v) {
                if (authenticationInput.length === 0) {
                  setAuthenticationInput([''])
                }
              } else {
                setAuthenticationInput([])
                onChangeNeedRestart({ authentication: [] })
              }
            }}
          />
        </SettingItem>

        {authenticationInput.length > 0 && (
          <SubPanel>
            {/* 验证列表 */}
            <SettingItem title={t('mihomo.userAuthList')} divider>
              {!areStringArraysEqual(authenticationInput, authentication) && (
                <Button
                  size="sm"
                  color="primary"
                  radius="full"
                  onPress={() => onChangeNeedRestart({ authentication: authenticationInput })}
                >
                  {t('common.confirm')}
                </Button>
              )}
            </SettingItem>
            <SubListPanel>
              <EditableList
                items={authenticationInput}
                onChange={(items) => setAuthenticationInput(items as string[])}
                placeholder={t('mihomo.username')}
                part2Placeholder={t('mihomo.password')}
                parse={parseAuth}
                format={formatAuth}
                divider={false}
                inputClassNames={CARD_STYLES.SETTING_INPUT}
              />
            </SubListPanel>

            {/* 跳过验证的 IP */}
            <SettingItem title={t('mihomo.skipAuthIps')}>
              {!areStringArraysEqual(skipAuthPrefixesInput, skipAuthPrefixes) && (
                <Button
                  size="sm"
                  color="primary"
                  radius="full"
                  onPress={() =>
                    onChangeNeedRestart({ 'skip-auth-prefixes': skipAuthPrefixesInput })
                  }
                >
                  {t('common.confirm')}
                </Button>
              )}
            </SettingItem>
            <SubListPanel>
              <EditableList
                items={skipAuthPrefixesInput}
                onChange={(items) => setSkipAuthPrefixesInput(items as string[])}
                placeholder={t('mihomo.ipRange')}
                disableFirst
                divider={false}
                inputClassNames={CARD_STYLES.SETTING_INPUT}
              />
            </SubListPanel>
          </SubPanel>
        )}
      </SettingCard>
    </>
  )
}

export default PortSetting
