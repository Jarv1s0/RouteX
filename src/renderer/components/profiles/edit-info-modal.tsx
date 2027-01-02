import {
  ModalBody,
  Button,
  Input,
  Dropdown,
  DropdownTrigger,
  DropdownMenu,
  DropdownItem
} from '@heroui/react'
import React, { useMemo, useState } from 'react'
import { useOverrideConfig } from '@renderer/hooks/use-override-config'
import { Plus, Trash2 } from 'lucide-react'
import { notifyError } from '@renderer/utils/notify'
import { useI18n } from '@renderer/i18n'
import AppSwitch from '@renderer/components/base/app-switch'
import BaseModal, { BaseModalHeader } from '@renderer/components/base/base-modal'
import HelpTooltip from '@renderer/components/base/help-tooltip'
import ModalFormField from '@renderer/components/base/modal-form-field'
import {
  MODAL_SECTION_INPUT_CLASSNAMES,
  ModalSettingRow,
  ModalSettingSection
} from '@renderer/components/base/modal-setting-section'
import SecondaryModalFooter from '@renderer/components/base/secondary-modal-footer'
import { CARD_STYLES } from '@renderer/utils/card-styles'

const overrideDropdownClassNames = {
  ...CARD_STYLES.GLASS_DROPDOWN,
  content: `${CARD_STYLES.GLASS_DROPDOWN.content} min-w-[168px]`
}

interface Props {
  item: ProfileItem
  updateProfileItem: (item: ProfileItem) => Promise<boolean | void>
  onClose: () => void
}

const EditInfoModal: React.FC<Props> = ({ item, updateProfileItem, onClose }) => {
  const { t } = useI18n()
  const { overrideConfig } = useOverrideConfig()
  const { items: overrideItems = [] } = overrideConfig || {}
  const [values, setValues] = useState({ ...item, autoUpdate: item.autoUpdate ?? true })
  const [saving, setSaving] = useState(false)

  const getOverrideItem = (id: string): OverrideItem | undefined =>
    overrideItems.find((overrideItem) => overrideItem.id === id)

  const globalOverrides = useMemo(
    () => overrideItems.filter((overrideItem) => overrideItem.global),
    [overrideItems]
  )

  const boundOverrides = useMemo(
    () =>
      (values.override ?? [])
        .map((id) => overrideItems.find((overrideItem) => overrideItem.id === id))
        .filter((overrideItem): overrideItem is OverrideItem =>
          Boolean(overrideItem && !overrideItem.global)
        ),
    [overrideItems, values.override]
  )

  const availableOverrides = useMemo(
    () =>
      overrideItems.filter(
        (overrideItem) => !values.override?.includes(overrideItem.id) && !overrideItem.global
      ),
    [overrideItems, values.override]
  )

  const onSave = async (): Promise<void> => {
    setSaving(true)
    try {
      const itemToSave = {
        ...values,
        interval: values.autoUpdate ? values.interval || 1440 : values.interval,
        override: values.override?.filter((id) => {
          const overrideItem = getOverrideItem(id)
          return overrideItem && !overrideItem.global
        })
      }

      const success = await updateProfileItem(itemToSave)
      if (success === false) {
        setSaving(false)
        return
      }
      onClose()
    } catch (e) {
      notifyError(e, {
        title: item.id ? t('profiles.saveInfoFailed') : t('profiles.importRemoteProfileFailed')
      })
      setSaving(false)
    }
  }

  return (
    <BaseModal
      size="lg"
      maxWidthPx={560}
      contentClassName="flex max-h-[calc(100vh-4rem)] flex-col overflow-hidden"
      onClose={onClose}
    >
      <BaseModalHeader
        title={item.id ? t('profiles.editInfo') : t('page.profiles.importRemote')}
        onClose={onClose}
      />
      <ModalBody className="flex-1 min-h-0 overflow-y-auto px-6 pt-0 pb-3">
        <div className="flex flex-col gap-4">
          {values.type === 'remote' ? (
            <div className="flex flex-col gap-2.5">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <ModalFormField label={t('confirm.name')}>
                  <Input
                    size="sm"
                    aria-label={t('confirm.name')}
                    classNames={CARD_STYLES.FORM_INPUT}
                    placeholder={t('profiles.newProfileName')}
                    value={values.name}
                    onValueChange={(v) => {
                      setValues({ ...values, name: v })
                    }}
                  />
                </ModalFormField>
                <ModalFormField label={t('profiles.customUa')}>
                  <Input
                    size="sm"
                    aria-label={t('profiles.customUa')}
                    classNames={CARD_STYLES.FORM_INPUT}
                    placeholder={t('profiles.customUaPlaceholder')}
                    value={values.ua ?? ''}
                    onValueChange={(v) => {
                      setValues({ ...values, ua: v.trim() || undefined })
                    }}
                  />
                </ModalFormField>
              </div>
              <ModalFormField label={t('profiles.url')}>
                <Input
                  size="sm"
                  aria-label={t('profiles.url')}
                  isClearable
                  classNames={CARD_STYLES.FORM_INPUT}
                  placeholder="https://..."
                  value={values.url}
                  onValueChange={(v) => {
                    setValues({ ...values, url: v })
                  }}
                />
              </ModalFormField>
            </div>
          ) : (
            <ModalFormField label={t('confirm.name')}>
              <Input
                size="sm"
                aria-label={t('confirm.name')}
                classNames={CARD_STYLES.FORM_INPUT}
                placeholder={t('profiles.newProfileName')}
                value={values.name}
                onValueChange={(v) => {
                  setValues({ ...values, name: v })
                }}
              />
            </ModalFormField>
          )}

          {values.type === 'remote' && (
            <ModalSettingSection title={t('profiles.updateOptions')}>
              <ModalSettingRow title={t('profiles.verifyFormat')}>
                <AppSwitch
                  size="sm"
                  aria-label={t('profiles.verifyFormat')}
                  isSelected={values.verify ?? false}
                  onValueChange={(v) => {
                    setValues({ ...values, verify: v })
                  }}
                />
              </ModalSettingRow>
              <ModalSettingRow title={t('profiles.useProxyUpdate')}>
                <AppSwitch
                  size="sm"
                  aria-label={t('profiles.useProxyUpdate')}
                  isSelected={values.useProxy ?? false}
                  onValueChange={(v) => {
                    setValues({ ...values, useProxy: v })
                  }}
                />
              </ModalSettingRow>
              <ModalSettingRow title={t('profiles.autoUpdate')}>
                <AppSwitch
                  size="sm"
                  aria-label={t('profiles.autoUpdate')}
                  isSelected={values.autoUpdate ?? false}
                  onValueChange={(v) => {
                    setValues({
                      ...values,
                      autoUpdate: v,
                      interval: v && !values.interval ? 1440 : values.interval
                    })
                  }}
                />
              </ModalSettingRow>
              {values.autoUpdate && (
                <ModalSettingRow
                  title={t('profiles.updateInterval')}
                  titleActions={
                    values.locked ? (
                      <HelpTooltip
                        content={t('profiles.remoteManagedInterval')}
                        className="h-5 w-5 min-w-5"
                      />
                    ) : undefined
                  }
                >
                  <Input
                    size="sm"
                    type="text"
                    inputMode="numeric"
                    aria-label={t('profiles.updateIntervalMinutes')}
                    className="w-[132px]"
                    classNames={MODAL_SECTION_INPUT_CLASSNAMES}
                    placeholder={t('profiles.defaultIntervalPlaceholder')}
                    value={values.interval === undefined ? '' : values.interval.toString()}
                    endContent={
                      <span className="text-xs text-foreground/55 whitespace-nowrap select-none">
                        {t('common.minutes')}
                      </span>
                    }
                    onValueChange={(v) => {
                      if (!/^\d*$/.test(v)) return
                      const parsed = parseInt(v)
                      setValues({ ...values, interval: isNaN(parsed) ? undefined : parsed })
                    }}
                    isDisabled={values.locked}
                  />
                </ModalSettingRow>
              )}
            </ModalSettingSection>
          )}

          <section className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2 px-1.5">
              <h3 className="text-xs font-semibold tracking-wide text-foreground/80">
                {t('profiles.overrides')}
              </h3>
              <Dropdown placement="bottom-end" classNames={overrideDropdownClassNames}>
                <DropdownTrigger>
                  <Button
                    size="sm"
                    variant="flat"
                    color="primary"
                    radius="full"
                    aria-label={t('common.add')}
                    startContent={<Plus className="text-[13px]" />}
                    className="h-6 min-w-0 px-2.5 text-xs font-medium"
                  >
                    {t('common.add')}
                  </Button>
                </DropdownTrigger>
                <DropdownMenu
                  variant="flat"
                  aria-label={t('profiles.overrides')}
                  classNames={CARD_STYLES.GLASS_DROPDOWN_MENU}
                  itemClasses={CARD_STYLES.GLASS_DROPDOWN_ITEM}
                  emptyContent={t('profiles.noOverrides')}
                  onAction={(key) => {
                    setValues({
                      ...values,
                      override: Array.from(values.override || []).concat(key.toString())
                    })
                  }}
                >
                  {availableOverrides.map((overrideItem) => (
                    <DropdownItem key={overrideItem.id} className="truncate">
                      <span className="block truncate" title={overrideItem.name}>
                        {overrideItem.name}
                      </span>
                    </DropdownItem>
                  ))}
                </DropdownMenu>
              </Dropdown>
            </div>
            <div
              className={`${CARD_STYLES.DETAIL_SURFACE} divide-y divide-default-200/70 dark:divide-white/[0.06]`}
            >
              {globalOverrides.length === 0 && boundOverrides.length === 0 ? (
                <div className="px-3.5 py-3 text-center text-xs text-foreground/55">
                  {t('profiles.noOverridesSelected')}
                </div>
              ) : (
                <>
                  {globalOverrides.map((overrideItem) => (
                    <div
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                      key={overrideItem.id}
                    >
                      <span
                        className="min-w-0 truncate text-sm font-medium text-foreground"
                        title={overrideItem.name}
                      >
                        {overrideItem.name}
                      </span>
                      <span className="shrink-0 rounded-full bg-default-200/60 px-2 py-0.5 text-[11px] font-medium text-foreground/75 dark:border dark:border-white/[0.06] dark:bg-white/[0.07]">
                        {t('profiles.globalSuffix')}
                      </span>
                    </div>
                  ))}
                  {boundOverrides.map((overrideItem) => (
                    <div
                      className="flex items-center justify-between gap-3 px-3.5 py-2"
                      key={overrideItem.id}
                    >
                      <span
                        className="min-w-0 truncate text-sm font-medium text-foreground"
                        title={overrideItem.name}
                      >
                        {overrideItem.name}
                      </span>
                      <Button
                        isIconOnly
                        color="danger"
                        variant="light"
                        size="sm"
                        radius="full"
                        aria-label={t('common.delete')}
                        title={t('common.delete')}
                        className="h-7 w-7 min-w-7 shrink-0 text-foreground/55 hover:text-danger"
                        onPress={() => {
                          setValues({
                            ...values,
                            override: values.override?.filter((id) => id !== overrideItem.id)
                          })
                        }}
                      >
                        <Trash2 className="text-[14px]" />
                      </Button>
                    </div>
                  ))}
                </>
              )}
            </div>
          </section>
        </div>
      </ModalBody>
      <SecondaryModalFooter
        cancelText={t('common.cancel')}
        onCancel={onClose}
        confirmText={item.id ? t('common.save') : t('common.import')}
        onConfirm={onSave}
        confirmLoading={saving}
      />
    </BaseModal>
  )
}

export default EditInfoModal
