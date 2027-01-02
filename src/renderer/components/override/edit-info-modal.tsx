import { ModalBody, Input, Select, SelectItem } from '@heroui/react'
import BaseModal, { BaseModalHeader } from '@renderer/components/base/base-modal'
import ModalFormField from '@renderer/components/base/modal-form-field'
import SecondaryModalFooter from '@renderer/components/base/secondary-modal-footer'
import React, { useState } from 'react'
import { notifyError } from '@renderer/utils/notify'
import { useI18n } from '@renderer/i18n'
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
      maxWidthPx={520}
      contentClassName="flex max-h-[calc(100vh-4rem)] flex-col overflow-hidden"
      onClose={onClose}
    >
      <BaseModalHeader
        title={item.id ? t('override.editTitle') : t('override.importRemote')}
        onClose={onClose}
      />
      <ModalBody className="flex-1 min-h-0 overflow-y-auto px-6 pt-0 pb-3">
        <div className="flex flex-col gap-3.5">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <ModalFormField label={t('override.name')}>
              <Input
                size="sm"
                aria-label={t('override.name')}
                classNames={CARD_STYLES.FORM_INPUT}
                value={values.name}
                onValueChange={(v) => {
                  setValues({ ...values, name: v })
                }}
              />
            </ModalFormField>
            <ModalFormField label={t('override.fileType')}>
              <Select
                size="sm"
                aria-label={t('override.fileType')}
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
            </ModalFormField>
          </div>

          {values.type === 'remote' && (
            <ModalFormField label={t('override.url')}>
              <Input
                size="sm"
                aria-label={t('override.url')}
                isClearable
                classNames={CARD_STYLES.FORM_INPUT}
                placeholder="https://..."
                value={values.url || ''}
                onValueChange={(v) => {
                  setValues({ ...values, url: v })
                }}
              />
            </ModalFormField>
          )}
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
