import React from 'react'
import { ModalHeader, ModalBody, Button, type ButtonProps } from '@heroui/react'
import BaseModal from '@renderer/components/base/base-modal'
import SecondaryModalFooter, {
  SECONDARY_MODAL_ACTION_CLASSNAMES
} from '@renderer/components/base/secondary-modal-footer'
import { useI18n } from '@renderer/i18n'

export interface ConfirmButton {
  key: string
  text: string
  color?: 'default' | 'primary' | 'secondary' | 'success' | 'warning' | 'danger'
  variant?: 'solid' | 'bordered' | 'light' | 'flat' | 'faded' | 'shadow' | 'ghost'
  onPress: () => void | Promise<void>
}

interface Props {
  onChange: (open: boolean) => void
  title?: string
  description?: React.ReactNode
  confirmText?: string
  cancelText?: string
  confirmColor?: ButtonProps['color']
  onConfirm?: () => void | Promise<void>
  buttons?: ConfirmButton[]
  className?: string
}

const ConfirmModal: React.FC<Props> = (props) => {
  const { t } = useI18n()
  const {
    onChange,
    title = t('confirm.title'),
    description,
    confirmText = t('common.confirm'),
    cancelText = t('common.cancel'),
    confirmColor = 'primary',
    onConfirm,
    buttons,
    className
  } = props

  const handleConfirm = async (): Promise<void> => {
    if (onConfirm) {
      await onConfirm()
    }
    onChange(false)
  }

  return (
    <BaseModal
      onClose={() => onChange(false)}
      size="5xl"
      maxWidthPx={400}
      zIndexClassName="z-[10000]"
      classNames={{ base: 'max-w-none w-full' }}
      contentClassName={className}
    >
      <div className="animate-pop-in">
        <ModalHeader>{title}</ModalHeader>
        <ModalBody>
          <div className="leading-relaxed">{description}</div>
        </ModalBody>
        {buttons && buttons.length > 0 ? (
          <SecondaryModalFooter>
            {buttons.map((button) => (
              <Button
                key={button.key}
                size="sm"
                radius="lg"
                color={button.color || 'primary'}
                variant={button.variant || 'solid'}
                className={
                  button.variant && button.variant !== 'solid'
                    ? SECONDARY_MODAL_ACTION_CLASSNAMES.cancel
                    : SECONDARY_MODAL_ACTION_CLASSNAMES.confirm
                }
                onPress={async () => {
                  await button.onPress()
                  onChange(false)
                }}
              >
                {button.text}
              </Button>
            ))}
          </SecondaryModalFooter>
        ) : (
          <SecondaryModalFooter
            cancelText={cancelText}
            onCancel={() => onChange(false)}
            confirmText={confirmText}
            confirmColor={confirmColor}
            onConfirm={() => void handleConfirm()}
          />
        )}
      </div>
    </BaseModal>
  )
}
export default ConfirmModal
