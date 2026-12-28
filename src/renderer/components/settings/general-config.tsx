import { formatErrorMessage, notifyError, notifySuccess } from '@renderer/utils/notify'
import React, { useState, useEffect } from 'react'
import SettingCard from '../base/base-setting-card'
import SettingItem from '../base/base-setting-item'
import SettingButton from '../base/setting-button'
import {
  Button,
  Tooltip,
  Input,
  Select,
  SelectItem
} from '@heroui/react'
import useSWR from 'swr'
import {
  checkAutoRun,
  disableAutoRun,
  enableAutoRun,
  checkUpdate,
  cancelUpdate,
  copyEnv,
  openConfigDir
} from '@renderer/api/app'
import { useAppConfig } from '@renderer/hooks/use-app-config'
import { RefreshCw } from 'lucide-react'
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
    pauseSSID,
    autoLightweight = false,
    updateChannel = 'stable',
    webdavAutoBackup = false,
    webdavBackupPending = false,
    webdavLastBackupError
  } = appConfig || {}

  const pauseSSIDArray = pauseSSID ?? emptyArray
  const [pauseSSIDInput, setPauseSSIDInput] = useState(pauseSSIDArray)

  const [isWebdavModalOpen, setIsWebdavModalOpen] = useState(false)

  const [previousPauseSSID, setPreviousPauseSSID] = useState(pauseSSIDArray)
  if (previousPauseSSID !== pauseSSIDArray) {
    setPreviousPauseSSID(pauseSSIDArray)
    setPauseSSIDInput(pauseSSIDArray)
  }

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
    const patch: Partial<AppConfig> = v
      ? { autoLightweight: true, autoLightweightMode: 'tray', autoLightweightDelay: 60 }
      : { autoLightweight: false }
    void patchAppConfig(patch).catch((error) => notifyError(error))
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
          <AppSwitch
            size="sm"
            isSelected={autoLightweight}
            onValueChange={handleAutoLightweightChange}
          />
        </SettingItem>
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
                <RefreshCw className="text-[14px]" />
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
          <SettingButton
            onPress={async () => {
              try {
                await openConfigDir()
              } catch (e) {
                notifyError(e)
              }
            }}
          >
            {t('settings.clash.openDir')}
          </SettingButton>
        </SettingItem>
        <SettingItem title={t('settings.clash.copyTerminalProxy')} divider>
          <SettingButton
            onPress={() => {
              const type = platform === 'win32' ? 'powershell' : 'bash'
              copyEnv(type)
            }}
          >
            {t('settings.clash.copyCommand')}
          </SettingButton>
        </SettingItem>

        <SettingItem title={t('settings.clash.pauseBySsid')} divider>
          <div className="flex items-center gap-2">
            {!areStringArraysEqual(pauseSSIDInput, pauseSSIDArray) && (
              <SettingButton
                color="primary"
                onPress={() => {
                  patchAppConfig({ pauseSSID: pauseSSIDInput }).catch((error) => notifyError(error))
                }}
              >
                {t('common.confirm')}
              </SettingButton>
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
          <div className="flex items-center gap-2">
            {webdavAutoBackup && (webdavLastBackupError || webdavBackupPending) && (
              <Tooltip
                content={
                  webdavLastBackupError
                    ? t('settings.webdav.lastBackupError', { error: webdavLastBackupError })
                    : t('settings.webdav.backupPending')
                }
              >
                <span
                  aria-label={
                    webdavLastBackupError
                      ? t('settings.webdav.autoBackupFailedTitle')
                      : t('settings.webdav.backupPending')
                  }
                  className={`h-2 w-2 shrink-0 rounded-full ${
                    webdavLastBackupError ? 'bg-danger' : 'bg-primary'
                  }`}
                />
              </Tooltip>
            )}
            <SettingButton onPress={() => setIsWebdavModalOpen(true)}>
              {t('settings.clash.syncConfig')}
            </SettingButton>
          </div>
        </SettingItem>
        <WebdavConfigModal isOpen={isWebdavModalOpen} onOpenChange={setIsWebdavModalOpen} />
      </SettingCard>
    </>
  )
}

export default GeneralConfig
