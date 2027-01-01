import { ModalBody, Input, Select, SelectItem } from '@heroui/react'
import BaseModal, { BaseModalHeader } from '@renderer/components/base/base-modal'
import SecondaryModalFooter from '@renderer/components/base/secondary-modal-footer'
import React, { useState } from 'react'
import SettingItem from '../base/base-setting-item'
import { notifyError } from '@renderer/utils/notify'
import { useI18n } from '@renderer/i18n'
import AppSwitch from '@renderer/components/base/app-switch'
import { CARD_STYLES } from '@renderer/utils/card-styles'
interface Props {
  item: OverrideItem
  updateOverrideItem: (item: OverrideItem) => Promise<boolean | void>
  onClose: () => void
}

const EditInfoModal: React.FC<Props> = (props) => {
  const { item, updateOverrideItem, onClose } = props
  const { t } = useI18n()
  const [values, setValues] = useState(item)
  const [saving, setSaving] = useState(false)
  const inputClassName = 'w-[80%] sm:w-[85%]'

  const onSave = async (): Promise<void> => {
    setSaving(true)
    try {
      const itemToSave = {
        ...values
      }

      const success = await updateOverrideItem(itemToSave)
      if (success === false) {
        setSaving(false)
        return
      }
      onClose()
    } catch (e) {
      notifyError(e, {
        title: item.id ? t('override.saveInfoFailed') : t('profiles.importOverrideFailed')
      })
      setSaving(false)
    }
  }

  return (
    <BaseModal
      size="md"
      maxWidthPx={720}
      contentClassName="flex max-h-[calc(100vh-4rem)] flex-col overflow-hidden"
      onClose={onClose}
    >
      <BaseModalHeader
        title={item.id ? t('override.editTitle') : t('override.importRemote')}
        onClose={onClose}
      />
      <ModalBody className="gap-4 px-6 pt-1 pb-3 overflow-y-auto">
        <SettingItem title={t('override.name')}>
          <Input
            size="sm"
            aria-label={t('override.name')}
            className={inputClassName}
            classNames={CARD_STYLES.FORM_INPUT}
            value={values.name}
            onValueChange={(v) => {
              setValues({ ...values, name: v })
            }}
          />
        </SettingItem>
        {values.type === 'remote' && (
          <SettingItem title={t('override.url')}>
            <Input
              size="sm"
              aria-label={t('override.url')}
              className={inputClassName}
              classNames={CARD_STYLES.FORM_INPUT}
              value={values.url || ''}
              onValueChange={(v) => {
                setValues({ ...values, url: v })
              }}
            />
          </SettingItem>
        )}
        <SettingItem title={t('override.fileType')}>
          <Select
            size="sm"
            aria-label={t('override.fileType')}
            className={inputClassName}
            classNames={CARD_STYLES.FORM_SELECT}
            disallowEmptySelection
            selectedKeys={[values.ext]}
            onSelectionChange={(keys) => {
              const key = Array.from(keys)[0] as 'js' | 'yaml' | undefined
              if (key) {
                setValues({ ...values, ext: key })
              }
            }}
          >
            <SelectItem key="yaml">YAML</SelectItem>
            <SelectItem key="js">JavaScript</SelectItem>
          </Select>
        </SettingItem>
        <SettingItem title={t('override.global')}>
          <AppSwitch
            size="sm"
            isSelected={values.global ?? false}
            onValueChange={(v) => {
              setValues({ ...values, global: v })
            }}
          />
        </SettingItem>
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
