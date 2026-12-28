import { notifyError } from '@renderer/utils/notify'
import { ModalBody, Input, Tab, Tabs, Tooltip } from '@heroui/react'
import React, { useState, useEffect, useRef, useCallback } from 'react'
import { useQueuedSettingSave } from '@renderer/hooks/use-queued-setting-save'
import { useAppConfig } from '@renderer/hooks/use-app-config'
import { getUserAgent } from '@renderer/api/app'
import { X } from 'lucide-react'
import BaseModal, { BaseModalHeader } from '@renderer/components/base/base-modal'
import { useI18n } from '@renderer/i18n'
import {
  MODAL_SECTION_INPUT_CLASSNAMES,
  MODAL_SECTION_TABS_CLASSNAMES,
  MODAL_SETTING_BODY_CLASSNAME,
  MODAL_SETTING_MODAL_OVERRIDES,
  ModalSettingRow,
  ModalSettingSection
} from '@renderer/components/base/modal-setting-section'

interface Props {
  onClose: () => void
}

const ProfileSettingModal: React.FC<Props> = (props) => {
  const { onClose } = props
  const { t } = useI18n()
  const { appConfig, patchAppConfig } = useAppConfig()

  const { profileDisplayDate = 'update', userAgent = '' } = appConfig || {}

  const [ua, setUa] = useState(userAgent ?? '')
  const [defaultUserAgent, setDefaultUserAgent] = useState<string>('')
  const userAgentFetchedRef = useRef(false)

  const uaRef = useRef(ua)
  uaRef.current = ua
  const [saveUa, isSavingUa] = useQueuedSettingSave(userAgent?.trim() ?? '')
  const uaTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const commitUa = useCallback(
    (nextRaw = uaRef.current) => {
      if (uaTimerRef.current !== null) {
        clearTimeout(uaTimerRef.current)
        uaTimerRef.current = null
      }
      saveUa(nextRaw.trim(), (userAgent) => patchAppConfig({ userAgent }))
    },
    [patchAppConfig, saveUa]
  )

  const scheduleUaSave = useCallback(
    (nextRaw: string) => {
      if (uaTimerRef.current !== null) {
        clearTimeout(uaTimerRef.current)
      }
      uaTimerRef.current = setTimeout(() => commitUa(nextRaw), 500)
    },
    [commitUa]
  )

  useEffect(() => {
    if (!userAgentFetchedRef.current) {
      userAgentFetchedRef.current = true
      getUserAgent()
        .then((resolved) => {
          setDefaultUserAgent(resolved)
        })
        .catch(() => {
          // ignore user-agent lookup failures
        })
    }
  }, [])

  useEffect(() => {
    if (uaTimerRef.current === null && !isSavingUa()) setUa(userAgent ?? '')
  }, [userAgent, isSavingUa])

  useEffect(() => {
    return () => {
      if (uaTimerRef.current !== null) {
        commitUa(uaRef.current)
      }
    }
  }, [commitUa])

  const uaPlaceholder = defaultUserAgent
    ? t('connections.defaultInterval', { value: defaultUserAgent })
    : undefined

  return (
    <BaseModal
      classNames={MODAL_SETTING_MODAL_OVERRIDES}
      size="md"
      maxWidthPx={560}
      contentClassName="flag-emoji"
      onClose={onClose}
    >
      <BaseModalHeader title={t('page.profiles.settings')} variant="compact" onClose={onClose} />
      <ModalBody className={MODAL_SETTING_BODY_CLASSNAME}>
          <ModalSettingSection>
            <ModalSettingRow title={t('profiles.displayDate')}>
              <Tabs
                aria-label={t('profiles.displayDate')}
                size="sm"
                classNames={MODAL_SECTION_TABS_CLASSNAMES}
                selectedKey={profileDisplayDate}
                onSelectionChange={async (v) => {
                  try {
                    await patchAppConfig({
                      profileDisplayDate: v as 'expire' | 'update'
                    })
                  } catch (error) {
                    notifyError(error)
                  }
                }}
              >
                <Tab key="update" title={t('profiles.updateTime')} />
                <Tab key="expire" title={t('profiles.expireTime')} />
              </Tabs>
            </ModalSettingRow>

            <ModalSettingRow title={t('profiles.userAgent')}>
              <Input
                size="sm"
                aria-label={t('profiles.userAgent')}
                className="w-full sm:w-[260px]"
                classNames={MODAL_SECTION_INPUT_CLASSNAMES}
                value={ua}
                placeholder={uaPlaceholder}
                onValueChange={(v) => {
                  setUa(v)
                  scheduleUaSave(v)
                }}
                onBlur={() => commitUa(ua)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    commitUa(ua)
                  }
                }}
                endContent={
                  ua.trim().length > 0 ? (
                    <Tooltip content={t('proxies.resetToDefault')}>
                      <button
                        type="button"
                        aria-label={t('proxies.resetToDefault')}
                        className="rounded-full p-0.5 text-foreground/60 transition-colors hover:bg-default-200/70 dark:hover:bg-white/10 hover:text-foreground"
                        onClick={() => {
                          setUa('')
                          commitUa('')
                        }}
                      >
                        <X className="text-sm" />
                      </button>
                    </Tooltip>
                  ) : null
                }
              />
            </ModalSettingRow>
          </ModalSettingSection>
        </ModalBody>
    </BaseModal>
  )
}

export default ProfileSettingModal
