import React from 'react'
import { ModalHeader, ModalBody, ModalFooter, Button } from '@heroui/react'
import BaseModal from '@renderer/components/base/base-modal'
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
    onConfirm,
    buttons,
    className
  } = props

  const renderButtons = () => {
    if (buttons && buttons.length > 0) {
      return buttons.map((button) => (
        <Button
          key={button.key}
          size="sm"
          radius="lg"
          color={button.color || 'primary'}
          variant={button.variant || 'solid'}
          onPress={async () => {
            await button.onPress()
            onChange(false)
          }}
        >
          {button.text}
        </Button>
      ))
    }

    return (
      <>
        <Button
          size="sm"
          variant="flat"
          radius="lg"
          onPress={() => onChange(false)}
          className="h-8 px-4 font-medium text-foreground/80"
        >
          {cancelText}
        </Button>
        <Button
          size="sm"
          color="danger"
          radius="lg"
          className="h-8 px-5 font-medium shadow-sm"
          onPress={async () => {
            if (onConfirm) {
              await onConfirm()
            }
            onChange(false)
          }}
        >
          {confirmText}
        </Button>
      </>
    )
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
        <ModalFooter className="px-6 pt-2 pb-3 gap-2">{renderButtons()}</ModalFooter>
      </div>
    </BaseModal>
  )
}
export default ConfirmModal
