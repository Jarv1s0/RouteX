import { formatErrorMessage, notifyError, notifySuccess } from '@renderer/utils/notify'
import React, { useState, useEffect } from 'react'
import SettingCard from '../base/base-setting-card'
import SettingItem from '../base/base-setting-item'
import {
  Button,
  Tooltip,
  Tabs,
  Tab,
  Input,
  Select,
  SelectItem,
  ModalBody
} from '@heroui/react'
import BaseModal, { BaseModalHeader } from '@renderer/components/base/base-modal'
import SecondaryModalFooter from '@renderer/components/base/secondary-modal-footer'
import { MODAL_SECTION_TABS_CLASSNAMES } from '@renderer/components/base/modal-setting-section'
import useSWR from 'swr'
import {
  checkAutoRun,
  disableAutoRun,
  enableAutoRun,
  relaunchApp,
  checkUpdate,
  cancelUpdate,
  copyEnv,
  openConfigDir
} from '@renderer/api/app'
import { useAppConfig } from '@renderer/hooks/use-app-config'
import { RefreshCw } from 'lucide-react'
import ConfirmModal from '../base/base-confirm'
import HelpTooltip from '../base/help-tooltip'
import { areStringArraysEqual } from '@renderer/utils/array'
import { platform } from '@renderer/utils/init'
import { ON, onIpc } from '@renderer/utils/ipc-channels'
import { useI18n, type LanguagePreference, type TranslationKey } from '@renderer/i18n'
import { CARD_STYLES } from '@renderer/utils/card-styles'

import WebdavConfigModal from './webdav-config-modal'

import AppSwitch from '@renderer/components/base/app-switch'
const UpdaterModal = React.lazy(() => import('../updater/updater-modal'))

const emptyArray: string[] = []
const LANGUAGE_OPTIONS: {
  key: LanguagePreference
  labelKey: TranslationKey
}[] = [
  { key: 'system', labelKey: 'common.system' },
  { key: 'zh-CN', labelKey: 'common.language.zhCN' },
  { key: 'en-US', labelKey: 'common.language.enUS' }
]

const UPDATE_CHANNEL_OPTIONS: {
  key: AppConfig['updateChannel']
  labelKey: TranslationKey
}[] = [
  { key: 'stable', labelKey: 'settings.system.updateChannelStable' },
  { key: 'autobuild', labelKey: 'settings.system.updateChannelAutobuild' }
]

const GeneralConfig: React.FC = () => {
  const { t, language, setLanguage } = useI18n()
  const { data: enable, mutate: mutateEnable } = useSWR('checkAutoRun', checkAutoRun)
  const { appConfig, patchAppConfig } = useAppConfig()
  const {
    silentStart = false,
    disableGPU = false,
    pauseSSID,
    autoLightweight = false,
    autoLightweightMode = 'core',
    hotReloadCoreOnSave = true,
    updateChannel = 'stable'
  } = appConfig || {}

  const pauseSSIDArray = pauseSSID ?? emptyArray
  const [pauseSSIDInput, setPauseSSIDInput] = useState(pauseSSIDArray)

  const [isWebdavModalOpen, setIsWebdavModalOpen] = useState(false)
  const [isLightweightModalOpen, setIsLightweightModalOpen] = useState(false)
  const [lightweightDelayInput, setLightweightDelayInput] = useState(() =>
    (appConfig?.autoLightweightDelay ?? '').toString()
  )

  useEffect(() => {
    setPauseSSIDInput(pauseSSIDArray)
  }, [pauseSSIDArray])

  useEffect(() => {
    setLightweightDelayInput((appConfig?.autoLightweightDelay ?? '').toString())
  }, [appConfig?.autoLightweightDelay])

  const commitLightweightDelay = async (rawValue: string): Promise<void> => {
    const parsed = parseInt(rawValue.trim(), 10)
    const normalized = Number.isFinite(parsed) && parsed >= 0 ? parsed : 0
    setLightweightDelayInput(normalized.toString())
    if (normalized !== appConfig?.autoLightweightDelay) {
      try {
        await patchAppConfig({ autoLightweightDelay: normalized })
      } catch (error) {
        notifyError(error)
      }
    }
  }

  const [showRestartConfirm, setShowRestartConfirm] = useState(false)
  const [pendingDisableGPU, setPendingDisableGPU] = useState(disableGPU)

  const [newVersion, setNewVersion] = useState('')
  const [releaseNotes, setReleaseNotes] = useState('')
  const [openUpdate, setOpenUpdate] = useState(false)
  const [checkingUpdate, setCheckingUpdate] = useState(false)
  const [changingUpdateChannel, setChangingUpdateChannel] = useState(false)
  const [updateStatus, setUpdateStatus] = useState<{
    downloading: boolean
    progress: number
    error?: string
  }>({
    downloading: false,
    progress: 0
  })

  useEffect(() => {
    const handleUpdateStatus = (status: typeof updateStatus): void => {
      setUpdateStatus(status)
    }
    return onIpc(ON.updateStatus, handleUpdateStatus)
  }, [])

  const handleCancelUpdate = async (): Promise<void> => {
    try {
      await cancelUpdate()
      setUpdateStatus({ downloading: false, progress: 0 })
    } catch (error) {
      notifyError(error)
    }
  }

  const handleAutoLightweightChange = (v: boolean): void => {
    void patchAppConfig({ autoLightweight: v }).catch((error) => notifyError(error))
    setIsLightweightModalOpen(v)
  }

  const handleUpdateChannelChange = async (
    nextChannel: AppConfig['updateChannel'] | undefined
  ): Promise<void> => {
    if (!nextChannel || nextChannel === updateChannel) return

    try {
      setChangingUpdateChannel(true)
      await patchAppConfig({ updateChannel: nextChannel })
      void checkUpdate(true)
    } catch (e) {
      notifyError(e)
    } finally {
      setChangingUpdateChannel(false)
    }
  }

  const handleCheckUpdate = async (): Promise<void> => {
    try {
      setCheckingUpdate(true)
      const availableVersion = await checkUpdate()
      if (availableVersion) {
        setNewVersion(availableVersion.version)
        setReleaseNotes(availableVersion.releaseNotes)
        setOpenUpdate(true)
        return
      }

      notifySuccess(t('settings.system.upToDate'))
    } catch (e) {
      const errorMessage = formatErrorMessage(e)
      if (errorMessage.includes('404')) {
        const description = t('settings.system.noUpdate')
        notifyError(description, {
          title: t('settings.system.checkFailed'),
          description
        })
      } else {
        notifyError(e)
      }
    } finally {
      setCheckingUpdate(false)
    }
  }

  return (
    <>
      {openUpdate && (
        <React.Suspense fallback={null}>
          <UpdaterModal
            onClose={() => setOpenUpdate(false)}
            version={newVersion}
            releaseNotes={releaseNotes}
            updateStatus={updateStatus}
            onCancel={handleCancelUpdate}
          />
        </React.Suspense>
      )}
      {showRestartConfirm && (
        <ConfirmModal
          title={t('settings.system.restartTitle')}
          description={
            <div>
              <p>{t('settings.system.restartDescription')}</p>
            </div>
          }
          confirmText={t('settings.system.restart')}
          cancelText={t('common.cancel')}
          onChange={(open) => {
            if (!open) {
              setPendingDisableGPU(disableGPU)
            }
            setShowRestartConfirm(open)
          }}
          onConfirm={async () => {
            try {
              await patchAppConfig({ disableGPU: pendingDisableGPU })
              await relaunchApp()
            } catch (error) {
              notifyError(error)
            }
          }}
        />
      )}
      <BaseModal
        isOpen={isLightweightModalOpen}
        onClose={() => {
          void commitLightweightDelay(lightweightDelayInput)
          setIsLightweightModalOpen(false)
        }}
        size="2xl"
        maxWidthPx={460}
      >
        {(onClose) => (
          <>
            <BaseModalHeader
              variant="compact"
              title={
                <span className="text-lg font-bold bg-clip-text text-transparent bg-gradient-to-r from-primary to-secondary">
                  {t('settings.clash.autoLightweight')}
                </span>
              }
              onClose={onClose}
            />
            <ModalBody className="py-2 px-4">
                <div className="flex flex-col gap-2">
                  <div className={`flex flex-col gap-2 ${CARD_STYLES.MODAL_OPTION_CARD} p-2 sm:flex-row sm:items-center sm:justify-between`}>
                    <span className="text-sm font-medium text-foreground/90">
                      {t('settings.clash.lightweightBehavior')}
                    </span>
                    <Tabs
                      size="sm"
                      classNames={MODAL_SECTION_TABS_CLASSNAMES}
                      selectedKey={autoLightweightMode}
                      onSelectionChange={(v) => {
                        const mode = v as 'core' | 'tray'
                        const patch: Partial<AppConfig> = { autoLightweightMode: mode }
                        if (mode === 'core' && !(Number(appConfig?.autoLightweightDelay) > 0)) {
                          patch.autoLightweightDelay = 1
                        }
                        void patchAppConfig(patch).catch((error) => notifyError(error))
                      }}
                    >
                      <Tab key="core" title={t('settings.clash.keepCore')} />
                      <Tab key="tray" title={t('settings.clash.closeRenderer')} />
                    </Tabs>
                  </div>
                  <div className={`flex flex-col gap-2 ${CARD_STYLES.MODAL_OPTION_CARD} p-2 sm:flex-row sm:items-center sm:justify-between`}>
                    <span className="text-sm font-medium text-foreground/90">
                      {t('settings.clash.lightweightDelay')}
                    </span>
                    <Input
                      size="sm"
                      aria-label={t('settings.clash.lightweightDelay')}
                      className="w-full sm:w-[120px]"
                      classNames={CARD_STYLES.SETTING_INPUT}
                      type="number"
                      min={0}
                      endContent={t('settings.clash.seconds')}
                      value={lightweightDelayInput}
                      onValueChange={setLightweightDelayInput}
                      onBlur={() => {
                        void commitLightweightDelay(lightweightDelayInput)
                      }}
                    />
                  </div>
                </div>
              </ModalBody>
            <SecondaryModalFooter confirmText={t('common.done')} onConfirm={onClose} />
          </>
        )}
      </BaseModal>
      <SettingCard title={t('settings.system.title')}>
        <SettingItem title={t('settings.system.autoLaunch')} divider>
          <AppSwitch
            size="sm"
            isSelected={enable}
            onValueChange={async (v) => {
              try {
                if (v) {
                  await enableAutoRun()
                } else {
                  await disableAutoRun()
                }
              } catch (e) {
                notifyError(e)
              } finally {
                mutateEnable()
              }
            }}
          />
        </SettingItem>
        <SettingItem title={t('settings.system.silentStart')} divider>
          <AppSwitch
            size="sm"
            isSelected={silentStart}
            onValueChange={(v) => {
              patchAppConfig({ silentStart: v }).catch((error) => notifyError(error))
            }}
          />
        </SettingItem>
        <SettingItem
          title={t('settings.clash.autoLightweight')}
          actions={<HelpTooltip content={t('settings.clash.autoLightweightHelp')} />}
          divider
        >
          <div className="flex items-center gap-2">
            {autoLightweight && (
              <Button size="sm" variant="flat" onPress={() => setIsLightweightModalOpen(true)}>
                {t('settings.clash.configureLightweight')}
              </Button>
            )}
            <AppSwitch
              size="sm"
              isSelected={autoLightweight}
              onValueChange={handleAutoLightweightChange}
            />
          </div>
        </SettingItem>
        {platform === 'win32' && (
          <SettingItem
            title={t('settings.system.disableGpu')}
            actions={<HelpTooltip content={t('settings.system.disableGpuHelp')} />}
            divider
          >
            <AppSwitch
              size="sm"
              isSelected={pendingDisableGPU}
              onValueChange={(v) => {
                setPendingDisableGPU(v)
                setShowRestartConfirm(true)
              }}
            />
          </SettingItem>
        )}
        <SettingItem title={t('settings.system.language')} divider>
          <Select
            classNames={CARD_STYLES.GLASS_SELECT}
            className="w-[116px]"
            size="sm"
            selectedKeys={new Set([language])}
            disallowEmptySelection={true}
            aria-label={t('settings.system.language')}
            onSelectionChange={(selection) => {
              const nextLanguage = selection.currentKey as LanguagePreference | undefined
              if (nextLanguage) {
                void setLanguage(nextLanguage).catch((error) => notifyError(error))
              }
            }}
          >
            {LANGUAGE_OPTIONS.map((option) => (
              <SelectItem key={option.key}>{t(option.labelKey)}</SelectItem>
            ))}
          </Select>
        </SettingItem>
        <SettingItem
          title={t('settings.system.softwareUpdate')}
          actions={<HelpTooltip content={t('settings.system.updateChannelHelp')} />}
        >
          <div className="flex items-center justify-end gap-2">
            <Tooltip content={t('settings.system.checkNow')}>
              <Button
                isIconOnly
                size="sm"
                variant="light"
                isLoading={checkingUpdate}
                isDisabled={changingUpdateChannel}
                aria-label={t('settings.system.checkNow')}
                onPress={handleCheckUpdate}
              >
                <RefreshCw className="text-lg" />
              </Button>
            </Tooltip>
            <Select
              classNames={CARD_STYLES.GLASS_SELECT}
              className="w-[116px]"
              size="sm"
              selectedKeys={new Set([updateChannel])}
              disallowEmptySelection={true}
              isDisabled={checkingUpdate || changingUpdateChannel}
              aria-label={t('settings.system.updateChannel')}
              onSelectionChange={(selection) =>
                void handleUpdateChannelChange(
                  selection.currentKey as AppConfig['updateChannel'] | undefined
                )
              }
            >
              {UPDATE_CHANNEL_OPTIONS.map((option) => (
                <SelectItem key={option.key}>{t(option.labelKey)}</SelectItem>
              ))}
            </Select>
          </div>
        </SettingItem>
      </SettingCard>

      <SettingCard title={t('settings.clash.title')}>
        <SettingItem title={t('settings.clash.openConfigDir')} divider>
          <Button
            size="sm"
            variant="flat"
            onPress={async () => {
              try {
                await openConfigDir()
              } catch (e) {
                notifyError(e)
              }
            }}
          >
            {t('settings.clash.openDir')}
          </Button>
        </SettingItem>
        <SettingItem title={t('settings.clash.copyTerminalProxy')} divider>
          <Button
            size="sm"
            variant="flat"
            onPress={() => {
              const type = platform === 'win32' ? 'powershell' : 'bash'
              copyEnv(type)
            }}
          >
            {t('settings.clash.copyCommand')}
          </Button>
        </SettingItem>
        {platform === 'win32' && (
          <SettingItem title={t('settings.clash.uwpTools')} divider>
            <Button size="sm" variant="flat" isDisabled>
              {t('uwp.toolUnavailable')}
            </Button>
          </SettingItem>
        )}

        <SettingItem
          title={t('settings.clash.hotReloadOnSave')}
          actions={<HelpTooltip content={t('settings.clash.hotReloadOnSaveHelp')} />}
          divider
        >
          <AppSwitch
            size="sm"
            isSelected={hotReloadCoreOnSave}
            onValueChange={(v) => {
              patchAppConfig({ hotReloadCoreOnSave: v }).catch((error) => notifyError(error))
            }}
          />
        </SettingItem>
        <SettingItem title={t('settings.clash.pauseBySsid')} divider>
          <div className="flex items-center gap-2">
            {!areStringArraysEqual(pauseSSIDInput, pauseSSIDArray) && (
              <Button
                size="sm"
                color="primary"
                radius="full"
                onPress={() => {
                  patchAppConfig({ pauseSSID: pauseSSIDInput }).catch((error) => notifyError(error))
                }}
              >
                {t('common.confirm')}
              </Button>
            )}
            <Input
              size="sm"
              className="w-[200px]"
              classNames={CARD_STYLES.SETTING_INPUT}
              placeholder={t('settings.clash.ssidPlaceholder')}
              value={pauseSSIDInput.join(',')}
              onValueChange={(v) => {
                setPauseSSIDInput(v ? v.split(',').map((s) => s.trim()) : [])
              }}
            />
          </div>
        </SettingItem>
        <SettingItem title={t('settings.clash.webdav')}>
          <Button size="sm" variant="flat" onPress={() => setIsWebdavModalOpen(true)}>
            {t('settings.clash.syncConfig')}
          </Button>
        </SettingItem>
        <WebdavConfigModal isOpen={isWebdavModalOpen} onOpenChange={setIsWebdavModalOpen} />
      </SettingCard>
    </>
  )
}

export default GeneralConfig
