import { notifyError, notifySuccess } from '@renderer/utils/notify'
import { applyConfigChange } from '@renderer/utils/core-restart'
import React, { useState } from 'react'
import SettingCard from '../base/base-setting-card'
import SettingItem from '../base/base-setting-item'
import SettingButton from '../base/setting-button'
import { Button, Input, Select, SelectItem, Tooltip } from '@heroui/react'
import { openExternalUrl } from '@renderer/api/app'
import { mihomoUpgradeUI } from '@renderer/api/mihomo'
import { useControledMihomoConfig } from '@renderer/hooks/use-controled-mihomo-config'
import EditableList from '../base/base-list-editor'
import { CloudDownload, ExternalLink, RefreshCw } from 'lucide-react'
import { isValidListenAddress } from '@renderer/utils/validate'
import { areStringArraysEqual } from '@renderer/utils/array'
import { useI18n } from '@renderer/i18n'
import { CARD_STYLES } from '@renderer/utils/card-styles'

import AppSwitch from '@renderer/components/base/app-switch'
import PasswordInput from '@renderer/components/base/password-input'
import { SubListPanel } from '@renderer/components/base/sub-panel'
const EXTERNAL_UI_PATH = 'ui'

function getExternalUiName(externalUiUrl: string): string {
  if (externalUiUrl.includes('zashboard')) {
    return 'zashboard'
  }
  if (externalUiUrl.includes('metacubexd')) {
    return 'metacubexd-gh-pages'
  }
  return 'ui'
}

function normalizeExternalUiPath(value: string): string {
  return value.trim().replace(/\\/g, '/').replace(/\/+$/, '')
}

function normalizeControllerForBrowser(value: string): string {
  const trimmed = value.trim()
  if (!trimmed) return ''

  if (trimmed.startsWith(':')) {
    return `127.0.0.1${trimmed}`
  }

  const ipv6Match = trimmed.match(/^\[([^\]]+)\]:(\d+)$/)
  if (ipv6Match) {
    const [, host, port] = ipv6Match
    const normalizedHost = host === '::' ? '127.0.0.1' : `[${host}]`
    return `${normalizedHost}:${port}`
  }

  const separatorIndex = trimmed.lastIndexOf(':')
  if (separatorIndex > 0) {
    const host = trimmed.slice(0, separatorIndex).trim()
    const port = trimmed.slice(separatorIndex + 1).trim()
    const normalizedHost =
      host === '' || host === '*' || host === '0.0.0.0' || host === '::' ? '127.0.0.1' : host
    return `${normalizedHost}:${port}`
  }

  return trimmed
}

function getIsMetaCubeXD(normalizedUiPath: string, externalUiUrl: string): boolean {
  return normalizedUiPath.includes('metacubexd') || externalUiUrl.includes('metacubexd')
}

function getIsZashboard(normalizedUiPath: string, externalUiUrl: string): boolean {
  return normalizedUiPath.includes('zashboard') || externalUiUrl.includes('zashboard')
}

function isolateMetaCubeXDLoopbackHost(host: string): string {
  const normalizedHost = host.toLowerCase()

  if (normalizedHost === '127.0.0.1') {
    return 'localhost'
  }

  if (normalizedHost === 'localhost') {
    return '127.0.0.1'
  }

  if (normalizedHost === '[::1]' || normalizedHost === '::1') {
    return 'localhost'
  }

  return host
}

export function buildExternalUiOpenUrl(
  controller: string,
  uiPath: string,
  externalUiUrl: string,
  secret: string
): string {
  const controllerUrl = new URL(`http://${controller}`)
  const host = controllerUrl.hostname
  const port = controllerUrl.port
  const normalizedUiPath = uiPath.trim() || 'ui'
  const uiBaseUrl = new URL('/ui/', controllerUrl)
  const isMetaCubeXD = getIsMetaCubeXD(normalizedUiPath, externalUiUrl)
  const isZashboard = getIsZashboard(normalizedUiPath, externalUiUrl)

  if (isMetaCubeXD) {
    uiBaseUrl.hostname = isolateMetaCubeXDLoopbackHost(host)
  }

  uiBaseUrl.searchParams.set('_routex', Date.now().toString())

  if (isZashboard) {
    const hashParams = new URLSearchParams({
      hostname: uiBaseUrl.hostname,
      port
    })
    if (secret) {
      hashParams.set('secret', secret)
    }
    uiBaseUrl.hash = `/setup?${hashParams.toString()}`
    return uiBaseUrl.toString()
  }

  if (isMetaCubeXD) {
    const setupParams = new URLSearchParams({
      hostname: uiBaseUrl.hostname,
      port
    })
    if (secret) {
      setupParams.set('secret', secret)
    }

    for (const [key, value] of setupParams) {
      uiBaseUrl.searchParams.set(key, value)
    }
    return uiBaseUrl.toString()
  }

  uiBaseUrl.searchParams.set('hostname', uiBaseUrl.hostname)
  uiBaseUrl.searchParams.set('port', port)
  if (secret) {
    uiBaseUrl.searchParams.set('secret', secret)
  }
  return uiBaseUrl.toString()
}

function resolveExternalUiOpenUrl(
  controller: string,
  uiPath: string,
  externalUiUrl: string,
  secret: string
): string | null {
  const normalizedController = normalizeControllerForBrowser(controller)
  if (!normalizedController) {
    return null
  }

  try {
    return buildExternalUiOpenUrl(normalizedController, uiPath, externalUiUrl, secret)
  } catch {
    return null
  }
}

const ControllerSetting: React.FC = () => {
  const { t } = useI18n()
  const { controledMihomoConfig } = useControledMihomoConfig()
  const {
    'external-controller': externalController = '',
    'external-ui': externalUi = '',
    'external-ui-url': externalUiUrl = '',
    'external-ui-name': externalUiName = '',
    'external-controller-cors': externalControllerCors,
    secret = ''
  } = controledMihomoConfig || {}
  const {
    'allow-origins': allowOrigins = [],
    'allow-private-network': allowPrivateNetwork = true
  } = externalControllerCors || {}

  const initialAllowOrigins = allowOrigins.length == 1 && allowOrigins[0] == '*' ? [] : allowOrigins
  const [allowOriginsInput, setAllowOriginsInput] = useState(initialAllowOrigins)
  const [externalControllerInput, setExternalControllerInput] = useState(externalController)
  const [externalUiUrlInput, setExternalUiUrlInput] = useState(externalUiUrl)
  const [secretInput, setSecretInput] = useState(secret)
  const [enableExternalUi, setEnableExternalUi] = useState(externalUi.trim() !== '')
  const [upgrading, setUpgrading] = useState(false)
  const [externalControllerError, setExternalControllerError] = useState<string | null>(() => {
    const r = isValidListenAddress(externalController)
    return r.ok ? null : (r.error ?? t('common.formatError'))
  })
  const persistedExternalController = externalController.trim()
  const persistedExternalUi = normalizeExternalUiPath(externalUi)
  const hasExternalController = persistedExternalController !== ''
  const expectedExternalUi = EXTERNAL_UI_PATH
  const expectedExternalUiName = getExternalUiName(externalUiUrlInput)
  const externalUiPathChanged =
    enableExternalUi &&
    (persistedExternalUi !== expectedExternalUi || externalUiName !== expectedExternalUiName)
  const browserOpenUrl =
    enableExternalUi && hasExternalController
      ? resolveExternalUiOpenUrl(
          persistedExternalController,
          persistedExternalUi,
          externalUiUrl,
          secret
        )
      : null

  const inputSourceKey = JSON.stringify([
    allowOrigins,
    externalController,
    externalUi,
    externalUiUrl,
    secret
  ])
  const [previousInputSource, setPreviousInputSource] = useState({ key: inputSourceKey, t })
  if (previousInputSource.key !== inputSourceKey || previousInputSource.t !== t) {
    setPreviousInputSource({ key: inputSourceKey, t })
    setAllowOriginsInput(allowOrigins.length == 1 && allowOrigins[0] == '*' ? [] : allowOrigins)
    setExternalControllerInput(externalController)
    setExternalUiUrlInput(externalUiUrl)
    setSecretInput(secret)
    setEnableExternalUi(externalUi.trim() !== '')

    const result = isValidListenAddress(externalController)
    setExternalControllerError(result.ok ? null : (result.error ?? t('common.formatError')))
  }

  const upgradeUI = async (): Promise<void> => {
    try {
      setUpgrading(true)
      await mihomoUpgradeUI()
      notifySuccess(t('mihomo.controllerUiUpdated'))
    } catch (e) {
      notifyError(e)
    } finally {
      setUpgrading(false)
    }
  }
  const onChangeNeedRestart = async (patch: Partial<MihomoConfig>): Promise<void> => {
    try {
      await applyConfigChange({ core: patch, restart: true })
      if ('external-ui-url' in patch) {
        setTimeout(async () => {
          await upgradeUI()
        }, 1000)
      }
    } catch (error) {
      notifyError(error)
    }
  }
  const generateRandomString = (length: number): string => {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
    const bytes = new Uint32Array(length)
    crypto.getRandomValues(bytes)
    return Array.from(bytes, (value) => chars[value % chars.length]).join('')
  }

  return (
    <SettingCard title={t('mihomo.externalController')} collapsible>
      <SettingItem title={t('mihomo.listenAddress')} divider>
        <div className="flex items-center">
          {externalControllerInput != externalController && !externalControllerError && (
            <SettingButton
              color="primary"
              className="mr-2"
              isDisabled={!!externalControllerError}
              onPress={() => {
                onChangeNeedRestart({
                  'external-controller': externalControllerInput
                })
              }}
            >
              {t('common.confirm')}
            </SettingButton>
          )}
          <Tooltip
            content={externalControllerError}
            placement="right"
            isOpen={!!externalControllerError}
            showArrow={true}
            color="danger"
            offset={10}
          >
            <Input
              size="sm"
              aria-label={t('mihomo.listenAddress')}
              isInvalid={!!externalControllerError}
              className="w-[200px]"
              classNames={CARD_STYLES.SETTING_INPUT}
              value={externalControllerInput}
              onValueChange={(v) => {
                setExternalControllerInput(v)
                const r = isValidListenAddress(v)
                setExternalControllerError(r.ok ? null : (r.error ?? t('common.formatError')))
              }}
            />
          </Tooltip>
        </div>
      </SettingItem>
      <SettingItem
        title={t('mihomo.secret')}
        actions={
          <Button
            size="sm"
            isIconOnly
            aria-label={t('mihomo.generateSecret')}
            title={t('mihomo.generateSecret')}
            variant="light"
            onPress={() => setSecretInput(generateRandomString(32))}
          >
            <RefreshCw className="text-[14px]" />
          </Button>
        }
        divider
      >
        <div className="flex items-center">
          {secretInput != secret && (
            <SettingButton
              color="primary"
              className="mr-2"
              onPress={() => {
                onChangeNeedRestart({ secret: secretInput })
              }}
            >
              {t('common.confirm')}
            </SettingButton>
          )}
          <PasswordInput
            size="sm"
            aria-label={t('mihomo.secret')}
            className="w-[200px]"
            classNames={CARD_STYLES.SETTING_INPUT}
            value={secretInput}
            onValueChange={setSecretInput}
          />
        </div>
      </SettingItem>
      <SettingItem title={t('mihomo.enableControllerUi')} divider>
        <AppSwitch
          size="sm"
          isSelected={enableExternalUi}
          onValueChange={(v) => {
            setEnableExternalUi(v)
            onChangeNeedRestart({
              'external-ui': v ? EXTERNAL_UI_PATH : undefined,
              'external-ui-name': v ? getExternalUiName(externalUiUrlInput) : undefined
            })
          }}
        />
      </SettingItem>
      {enableExternalUi && (
        <SettingItem
          title={t('mihomo.controllerUi')}
          divider
          actions={
            <>
              <Button
                size="sm"
                isIconOnly
                aria-label={t('mihomo.updateControllerUi')}
                title={t('mihomo.updateControllerUi')}
                variant="light"
                isLoading={upgrading}
                onPress={upgradeUI}
              >
                <CloudDownload className="text-[14px]" />
              </Button>
              <Button
                aria-label={t('mihomo.openInBrowser')}
                title={t('mihomo.openInBrowser')}
                isIconOnly
                size="sm"
                className="app-nodrag"
                variant="light"
                isDisabled={upgrading || !browserOpenUrl || externalUiPathChanged}
                onPress={() => {
                  if (!browserOpenUrl) {
                    notifyError(t('mihomo.invalidControllerUiAddress'))
                    return
                  }

                  void openExternalUrl(browserOpenUrl).catch((error) => {
                    notifyError(error)
                  })
                }}
              >
                <ExternalLink className="text-[14px]" />
              </Button>
            </>
          }
        >
          <div className="flex items-center">
            {(externalUiUrlInput != externalUiUrl || externalUiPathChanged) && (
              <SettingButton
                color="primary"
                className="mr-2"
                onPress={() => {
                  onChangeNeedRestart({
                    'external-ui': enableExternalUi ? EXTERNAL_UI_PATH : undefined,
                    'external-ui-url': externalUiUrlInput,
                    'external-ui-name': enableExternalUi
                      ? getExternalUiName(externalUiUrlInput)
                      : undefined
                  })
                }}
              >
                {t('common.confirm')}
              </SettingButton>
            )}
            <Select
              aria-label={t('mihomo.controllerUi')}
              classNames={CARD_STYLES.GLASS_SELECT}
              className="w-[150px]"
              size="sm"
              selectedKeys={new Set([externalUiUrlInput])}
              disallowEmptySelection={true}
              onSelectionChange={(v) => {
                const newUrl = v.currentKey as string
                setExternalUiUrlInput(newUrl)
              }}
            >
              <SelectItem key="https://github.com/Zephyruso/zashboard/releases/latest/download/dist.zip">
                zashboard
              </SelectItem>
              <SelectItem key="https://github.com/MetaCubeX/metacubexd/archive/refs/heads/gh-pages.zip">
                metacubexd
              </SelectItem>
            </Select>
          </div>
        </SettingItem>
      )}
      <SettingItem title={t('mihomo.allowPrivateNetwork')} divider>
        <AppSwitch
          size="sm"
          isSelected={allowPrivateNetwork}
          onValueChange={(v) => {
            onChangeNeedRestart({
              'external-controller-cors': {
                ...externalControllerCors,
                'allow-private-network': v
              }
            })
          }}
        />
      </SettingItem>
      <SettingItem title={t('mihomo.allowedOrigins')} divider={false}>
        {!areStringArraysEqual(allowOriginsInput, initialAllowOrigins) && (
          <SettingButton
            color="primary"
            onPress={() => {
              const finalOrigins = allowOriginsInput.length == 0 ? ['*'] : allowOriginsInput
              onChangeNeedRestart({
                'external-controller-cors': {
                  ...externalControllerCors,
                  'allow-origins': finalOrigins
                }
              })
            }}
          >
            {t('common.confirm')}
          </SettingButton>
        )}
      </SettingItem>
      <SubListPanel>
        <EditableList
          items={allowOriginsInput}
          onChange={(items) => setAllowOriginsInput(items as string[])}
          divider={false}
          inputClassNames={CARD_STYLES.SETTING_INPUT}
        />
      </SubListPanel>
    </SettingCard>
  )
}

export default ControllerSetting
