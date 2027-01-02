import { formatErrorMessage, notifyError, notifySuccess } from '@renderer/utils/notify'
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Button, Input, ModalBody, Tab, Tabs } from '@heroui/react'
import AppSwitch from '@renderer/components/base/app-switch'
import BaseModal, { BaseModalHeader } from '@renderer/components/base/base-modal'
import HelpTooltip from '@renderer/components/base/help-tooltip'
import ModalFormField from '@renderer/components/base/modal-form-field'
import { MODAL_SECTION_TABS_CLASSNAMES } from '@renderer/components/base/modal-setting-section'
import PasswordInput from '@renderer/components/base/password-input'
import SecondaryModalFooter from '@renderer/components/base/secondary-modal-footer'
import { useAppConfig } from '@renderer/hooks/use-app-config'
import { webdavBackup, listWebdavBackups } from '@renderer/api/webdav'
import dayjs from '@renderer/utils/dayjs'
import debounce from '@renderer/utils/debounce'
import WebdavRestoreModal from './webdav-restore-modal'
import { CARD_STYLES } from '@renderer/utils/card-styles'
import { useI18n } from '@renderer/i18n'
import { CloudDownload, CloudUpload } from 'lucide-react'

interface Props {
  isOpen: boolean
  onOpenChange: (isOpen: boolean) => void
}

type WebdavField = 'webdavUrl' | 'webdavUsername' | 'webdavPassword' | 'webdavDir'
type WebdavState = Record<WebdavField, string>

const WEBDAV_RETENTION_OPTIONS = [5, 10, 20, 0] as const
const DEFAULT_WEBDAV_MAX_BACKUPS = 10

const WebdavFieldInput: React.FC<{
  title: string
  field: WebdavField
  value: string
  placeholder?: string
  onValueChange: (field: WebdavField, value: string) => void
}> = ({ title, field, value, placeholder, onValueChange }) => (
  <ModalFormField label={title}>
    <Input
      size="sm"
      placeholder={placeholder}
      aria-label={title}
      classNames={CARD_STYLES.FORM_INPUT}
      value={value}
      onValueChange={(nextValue) => onValueChange(field, nextValue)}
    />
  </ModalFormField>
)

const WebdavConfigModal: React.FC<Props> = ({ isOpen, onOpenChange }) => {
  const { t } = useI18n()
  const { appConfig, patchAppConfig } = useAppConfig()
  const {
    webdavUrl = '',
    webdavUsername = '',
    webdavPassword = '',
    webdavDir = 'routex',
    webdavAutoBackup = false,
    webdavMaxBackups = DEFAULT_WEBDAV_MAX_BACKUPS,
    webdavLastBackupAt,
    webdavLastBackupError,
    webdavBackupPending = false
  } = appConfig || {}

  const [webdav, setWebdav] = useState<WebdavState>({
    webdavUrl,
    webdavUsername,
    webdavPassword,
    webdavDir
  })
  const [autoBackup, setAutoBackup] = useState<boolean>(webdavAutoBackup)
  const [maxBackups, setMaxBackups] = useState<number>(webdavMaxBackups)
  const [backuping, setBackuping] = useState(false)
  const [loadingBackups, setLoadingBackups] = useState(false)
  const [filenames, setFilenames] = useState<string[]>([])
  const [restoreOpen, setRestoreOpen] = useState(false)
  const pendingPatchRef = useRef<Partial<AppConfig>>({})
  const pendingPatchPromiseRef = useRef<Promise<void> | null>(null)
  const inFlightPatchRef = useRef<Partial<AppConfig>>({})

  useEffect(() => {
    const pendingPatch = { ...inFlightPatchRef.current, ...pendingPatchRef.current }
    setWebdav({
      webdavUrl: pendingPatch.webdavUrl ?? webdavUrl,
      webdavUsername: pendingPatch.webdavUsername ?? webdavUsername,
      webdavPassword: pendingPatch.webdavPassword ?? webdavPassword,
      webdavDir: pendingPatch.webdavDir ?? webdavDir
    })
    setAutoBackup(pendingPatch.webdavAutoBackup ?? webdavAutoBackup)
    setMaxBackups(pendingPatch.webdavMaxBackups ?? webdavMaxBackups)
  }, [
    isOpen,
    webdavUrl,
    webdavUsername,
    webdavPassword,
    webdavDir,
    webdavAutoBackup,
    webdavMaxBackups
  ])

  const flushPendingPatch = useCallback(async (): Promise<void> => {
    while (true) {
      const inFlight = pendingPatchPromiseRef.current
      if (inFlight) {
        await inFlight
        continue
      }

      const patch = pendingPatchRef.current
      if (Object.keys(patch).length === 0) return
      pendingPatchRef.current = {}
      inFlightPatchRef.current = patch
      const request = patchAppConfig(patch).catch((error) => {
        pendingPatchRef.current = { ...patch, ...pendingPatchRef.current }
        throw error
      })
      pendingPatchPromiseRef.current = request
      try {
        await request
      } finally {
        if (pendingPatchPromiseRef.current === request) {
          pendingPatchPromiseRef.current = null
        }
        if (inFlightPatchRef.current === patch) {
          inFlightPatchRef.current = {}
        }
      }
    }
  }, [patchAppConfig])

  const debouncedPatch = useMemo(
    () =>
      debounce(() => {
        void flushPendingPatch().catch((error) => notifyError(error))
      }, 500),
    [flushPendingPatch]
  )

  useEffect(() => {
    return () => debouncedPatch.cancel()
  }, [debouncedPatch])

  const handleValueChange = (field: WebdavField, value: string): void => {
    setWebdav((prev) => ({ ...prev, [field]: value }))
    pendingPatchRef.current = { ...pendingPatchRef.current, [field]: value }
    debouncedPatch()
  }

  const handleToggleAutoBackup = (enabled: boolean): void => {
    setAutoBackup(enabled)
    debouncedPatch.cancel()
    pendingPatchRef.current = { ...pendingPatchRef.current, webdavAutoBackup: enabled }
    void flushPendingPatch().catch((error) => notifyError(error))
  }

  const handleMaxBackupsChange = (value: number): void => {
    setMaxBackups(value)
    debouncedPatch.cancel()
    pendingPatchRef.current = { ...pendingPatchRef.current, webdavMaxBackups: value }
    void flushPendingPatch().catch((error) => notifyError(error))
  }

  const retentionOptions = useMemo(() => {
    const options: number[] = [...WEBDAV_RETENTION_OPTIONS]
    if (!options.includes(maxBackups)) {
      options.push(maxBackups)
    }
    return options
  }, [maxBackups])

  const lastBackupText = useMemo(() => {
    if (!webdavLastBackupAt) return null
    return dayjs(webdavLastBackupAt).format('YYYY/MM/DD HH:mm')
  }, [webdavLastBackupAt])

  const handleCloseModal = (): void => {
    debouncedPatch.cancel()
    void flushPendingPatch().catch((error) => notifyError(error))
    onOpenChange(false)
  }

  const handleBackup = async () => {
    if (backuping || loadingBackups) return
    setBackuping(true)
    try {
      debouncedPatch.cancel()
      await flushPendingPatch()
      await webdavBackup()
      notifySuccess(t('settings.webdav.backupSuccess'))
    } catch (e) {
      notifyError(e)
    } finally {
      setBackuping(false)
    }
  }

  const handleOpenRestore = async () => {
    if (backuping || loadingBackups) return
    setLoadingBackups(true)
    try {
      debouncedPatch.cancel()
      await flushPendingPatch()
      const files = await listWebdavBackups()
      setFilenames(files)
      setRestoreOpen(true)
    } catch (e) {
      notifyError(t('settings.webdav.listFailed', { error: formatErrorMessage(e) }))
    } finally {
      setLoadingBackups(false)
    }
  }

  return (
    <>
      <BaseModal
        isOpen={isOpen}
        onClose={handleCloseModal}
        size="2xl"
        maxWidthPx={540}
      >
        {(onClose) => (
          <>
            <BaseModalHeader title={t('settings.webdav.title')} onClose={onClose} />
            <ModalBody className="px-6 pt-0 pb-2">
                <div className="flex flex-col">
                  <WebdavFieldInput
                    title={t('settings.webdav.url')}
                    field="webdavUrl"
                    value={webdav.webdavUrl}
                    placeholder="https://example.com/webdav"
                    onValueChange={handleValueChange}
                  />
                  <div className="mt-2">
                    <WebdavFieldInput
                      title={t('settings.webdav.dir')}
                      field="webdavDir"
                      value={webdav.webdavDir}
                      placeholder="routex"
                      onValueChange={handleValueChange}
                    />
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <WebdavFieldInput
                      title={t('settings.webdav.username')}
                      field="webdavUsername"
                      value={webdav.webdavUsername}
                      placeholder="Username"
                      onValueChange={handleValueChange}
                    />
                    <ModalFormField label={t('settings.webdav.password')}>
                      <PasswordInput
                        size="sm"
                        placeholder="Password"
                        aria-label={t('settings.webdav.password')}
                        classNames={CARD_STYLES.FORM_INPUT}
                        value={webdav.webdavPassword}
                        onValueChange={(value) => handleValueChange('webdavPassword', value)}
                      />
                    </ModalFormField>
                  </div>

                  <div className={`mt-3 flex flex-col gap-2.5 px-4 py-3 ${CARD_STYLES.MODAL_ITEM_CARD}`}>
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-1">
                        <span className="text-sm font-medium text-foreground">
                          {t('settings.webdav.autoBackup')}
                        </span>
                        <HelpTooltip
                          content={t('settings.webdav.autoBackupDesc')}
                          className="h-5 w-5 min-w-5"
                        />
                      </div>
                      <AppSwitch
                        size="sm"
                        aria-label={t('settings.webdav.autoBackup')}
                        isSelected={autoBackup}
                        onValueChange={handleToggleAutoBackup}
                      />
                    </div>
                    {autoBackup && (
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-sm font-medium text-foreground/85">
                          {t('settings.webdav.maxBackups')}
                        </span>
                        <Tabs
                          size="sm"
                          aria-label={t('settings.webdav.maxBackups')}
                          classNames={MODAL_SECTION_TABS_CLASSNAMES}
                          selectedKey={String(maxBackups)}
                          onSelectionChange={(key) => {
                            const parsed = Number(key)
                            if (Number.isFinite(parsed) && parsed >= 0) {
                              handleMaxBackupsChange(parsed)
                            }
                          }}
                        >
                          {retentionOptions.map((count) => (
                            <Tab
                              key={String(count)}
                              title={
                                count === 0
                                  ? t('settings.webdav.maxBackupsUnlimited')
                                  : t('settings.webdav.maxBackupsCount', { count })
                              }
                            />
                          ))}
                        </Tabs>
                      </div>
                    )}
                    {(lastBackupText || (autoBackup && (webdavBackupPending || webdavLastBackupError))) && (
                      <div className="flex flex-col gap-0.5 text-xs">
                        {lastBackupText && (
                          <span className="text-foreground/60">
                            {t('settings.webdav.lastBackup', { time: lastBackupText })}
                          </span>
                        )}
                        {autoBackup && webdavBackupPending && !webdavLastBackupError && (
                          <span className="text-primary/85">
                            {t('settings.webdav.backupPending')}
                          </span>
                        )}
                        {autoBackup && webdavLastBackupError && (
                          <span
                            className="truncate text-danger/90"
                            title={t('settings.webdav.lastBackupError', {
                              error: webdavLastBackupError
                            })}
                          >
                            {t('settings.webdav.lastBackupError', { error: webdavLastBackupError })}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <Button
                      size="sm"
                      color="primary"
                      variant="flat"
                      radius="lg"
                      isLoading={backuping}
                      isDisabled={loadingBackups}
                      startContent={!backuping ? <CloudUpload className="text-base" /> : undefined}
                      onPress={handleBackup}
                      className="h-9 font-medium"
                    >
                      {t('settings.webdav.backupNow')}
                    </Button>
                    <Button
                      size="sm"
                      color="secondary"
                      variant="flat"
                      radius="lg"
                      isLoading={loadingBackups}
                      isDisabled={backuping}
                      startContent={
                        !loadingBackups ? <CloudDownload className="text-base" /> : undefined
                      }
                      onPress={handleOpenRestore}
                      className="h-9 font-medium"
                    >
                      {t('settings.webdav.restore')}
                    </Button>
                  </div>
                </div>
              </ModalBody>
            <SecondaryModalFooter confirmText={t('common.done')} onConfirm={onClose} />
          </>
        )}
      </BaseModal>
      {restoreOpen && (
        <WebdavRestoreModal filenames={filenames} onClose={() => setRestoreOpen(false)} />
      )}
    </>
  )
}

export default WebdavConfigModal
