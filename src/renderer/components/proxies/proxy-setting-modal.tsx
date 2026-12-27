import { notifyError } from '@renderer/utils/notify'
import { ModalBody, Input, Select, SelectItem, Tab, Tabs, Tooltip } from '@heroui/react'
import React, { useState, useEffect, useRef, useCallback } from 'react'
import { useQueuedSettingSave } from '@renderer/hooks/use-queued-setting-save'
import { Link, X } from 'lucide-react'
import ProxyChainModal from './proxy-chain-modal'
import { useAppConfig } from '@renderer/hooks/use-app-config'
import BaseModal, { BaseModalHeader } from '@renderer/components/base/base-modal'
import {
  MODAL_SECTION_INPUT_CLASSNAMES,
  MODAL_SECTION_SELECT_CLASSNAMES,
  MODAL_SECTION_TABS_CLASSNAMES,
  MODAL_SETTING_BODY_CLASSNAME,
  MODAL_SETTING_MODAL_OVERRIDES,
  ModalSettingRow,
  ModalSettingSection
} from '@renderer/components/base/modal-setting-section'
import { useI18n } from '@renderer/i18n'
import AppSwitch from '@renderer/components/base/app-switch'
import SettingButton from '@renderer/components/base/setting-button'

interface Props {
  onClose: () => void
}

const ProxySettingModal: React.FC<Props> = (props) => {
  const { onClose } = props
  const { t } = useI18n()
  const { appConfig, patchAppConfig } = useAppConfig()

  const {
    proxyCols = 'auto',
    proxyDisplayOrder = 'default',
    autoCloseConnection = true,
    delayTestUrl = '',
    autoDelayTestOnShow = true
  } = appConfig || {}

  const [url, setUrl] = useState(delayTestUrl ?? '')
  const [showChainModal, setShowChainModal] = useState(false)

  const urlRef = useRef(url)
  urlRef.current = url
  const [saveUrl, isSavingUrl] = useQueuedSettingSave(delayTestUrl?.trim() ?? '')
  const urlTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const commitUrl = useCallback(
    (nextRawUrl: string) => {
      if (urlTimerRef.current !== null) {
        clearTimeout(urlTimerRef.current)
        urlTimerRef.current = null
      }
      saveUrl(nextRawUrl.trim(), (delayTestUrl) => patchAppConfig({ delayTestUrl }))
    },
    [patchAppConfig, saveUrl]
  )

  const scheduleUrlSave = useCallback(
    (nextRawUrl: string) => {
      if (urlTimerRef.current !== null) {
        clearTimeout(urlTimerRef.current)
      }
      urlTimerRef.current = setTimeout(() => commitUrl(nextRawUrl), 500)
    },
    [commitUrl]
  )

  useEffect(() => {
    if (urlTimerRef.current === null && !isSavingUrl()) setUrl(delayTestUrl ?? '')
  }, [delayTestUrl, isSavingUrl])

  // 组件卸载或关闭弹窗前刷新挂起的测速地址保存，防止修改后立即关闭丢失
  useEffect(() => {
    return () => {
      if (urlTimerRef.current !== null) {
        commitUrl(urlRef.current)
      }
    }
  }, [commitUrl])

  return (
    <>
      <BaseModal
        classNames={MODAL_SETTING_MODAL_OVERRIDES}
        size="lg"
        maxWidthPx={680}
        onClose={onClose}
      >
        <BaseModalHeader title={t('page.proxies.settings')} variant="compact" onClose={onClose} />
        <ModalBody className={MODAL_SETTING_BODY_CLASSNAME}>
            <ModalSettingSection title={t('proxies.section.view')}>
              <ModalSettingRow title={t('proxies.columns')}>
                <Select
                  aria-label={t('proxies.columns')}
                  classNames={MODAL_SECTION_SELECT_CLASSNAMES}
                  className="w-full sm:w-[150px]"
                  size="sm"
                  selectedKeys={new Set([proxyCols])}
                  disallowEmptySelection={true}
                  onSelectionChange={async (v) => {
                    try {
                      await patchAppConfig({
                        proxyCols: v.currentKey as 'auto' | '1' | '2' | '3' | '4'
                      })
                    } catch (error) {
                      notifyError(error)
                    }
                  }}
                >
                  <SelectItem key="auto">{t('proxies.column.auto')}</SelectItem>
                  <SelectItem key="1">{t('proxies.column.one')}</SelectItem>
                  <SelectItem key="2">{t('proxies.column.two')}</SelectItem>
                  <SelectItem key="3">{t('proxies.column.three')}</SelectItem>
                  <SelectItem key="4">{t('proxies.column.four')}</SelectItem>
                </Select>
              </ModalSettingRow>

              <ModalSettingRow title={t('proxies.sortMode')}>
                <Tabs
                  aria-label={t('proxies.sortMode')}
                  size="sm"
                  classNames={MODAL_SECTION_TABS_CLASSNAMES}
                  selectedKey={proxyDisplayOrder}
                  onSelectionChange={async (v) => {
                    try {
                      await patchAppConfig({
                        proxyDisplayOrder: v as 'default' | 'delay' | 'name'
                      })
                    } catch (error) {
                      notifyError(error)
                    }
                  }}
                >
                  <Tab key="default" title={t('proxies.sort.default')} />
                  <Tab key="delay" title={t('proxies.sort.delay')} />
                  <Tab key="name" title={t('proxies.sort.name')} />
                </Tabs>
              </ModalSettingRow>
            </ModalSettingSection>

            <ModalSettingSection title={t('proxies.section.behavior')}>
              <ModalSettingRow title={t('page.proxies.manageChains')}>
                <SettingButton
                  color="primary"
                  startContent={<Link className="text-[14px]" />}
                  onPress={() => setShowChainModal(true)}
                >
                  {t('common.manage')}
                </SettingButton>
              </ModalSettingRow>

              <ModalSettingRow title={t('proxies.autoCloseConnection')}>
                <AppSwitch
                  size="sm"
                  aria-label={t('proxies.autoCloseConnection')}
                  isSelected={autoCloseConnection}
                  onValueChange={(v) => {
                    patchAppConfig({ autoCloseConnection: v }).catch((error) => notifyError(error))
                  }}
                />
              </ModalSettingRow>

              <ModalSettingRow title={t('proxies.autoDelayTest')}>
                <AppSwitch
                  size="sm"
                  aria-label={t('proxies.autoDelayTest')}
                  isSelected={autoDelayTestOnShow}
                  onValueChange={(v) => {
                    patchAppConfig({ autoDelayTestOnShow: v }).catch((error) => notifyError(error))
                  }}
                />
              </ModalSettingRow>

              <ModalSettingRow title={t('proxies.delayTestUrl')}>
                <Input
                  size="sm"
                  aria-label={t('proxies.delayTestUrl')}
                  className="w-full sm:w-[340px]"
                  classNames={MODAL_SECTION_INPUT_CLASSNAMES}
                  value={url}
                  placeholder={t('proxies.delayTestUrlPlaceholder')}
                  onValueChange={(v) => {
                    setUrl(v)
                    scheduleUrlSave(v)
                  }}
                  onBlur={() => commitUrl(url)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      commitUrl(url)
                    }
                  }}
                  endContent={
                    url.trim().length > 0 ? (
                      <Tooltip content={t('proxies.resetToDefault')}>
                        <button
                          type="button"
                          aria-label={t('proxies.resetToDefault')}
                          className="rounded-full p-0.5 text-foreground/60 transition-colors hover:bg-default-200/70 dark:hover:bg-white/10 hover:text-foreground"
                          onClick={() => {
                            setUrl('')
                            commitUrl('')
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
      {showChainModal && <ProxyChainModal onClose={() => setShowChainModal(false)} />}
    </>
  )
}

export default ProxySettingModal
