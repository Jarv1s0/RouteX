import { Button, cn, ModalFooter, type ButtonProps } from '@heroui/react'
import React from 'react'

export const SECONDARY_MODAL_ACTION_CLASSNAMES = {
  cancel: 'h-8 px-4 font-medium text-foreground/80',
  confirm: 'h-8 px-5 font-medium shadow-sm'
} as const

interface SecondaryModalFooterProps {
  cancelText?: string
  onCancel?: () => void
  cancelDisabled?: boolean
  cancelStartContent?: React.ReactNode
  confirmText?: string
  onConfirm?: () => void
  confirmDisabled?: boolean
  confirmLoading?: boolean
  confirmColor?: ButtonProps['color']
  confirmVariant?: ButtonProps['variant']
  confirmStartContent?: React.ReactNode
  leftContent?: React.ReactNode
  extraActions?: React.ReactNode
  className?: string
  children?: React.ReactNode
}

/**
 * 二级弹窗统一底栏：封装标准内边距、取消/确认按钮尺寸及左右扩展区。
 */
const SecondaryModalFooter: React.FC<SecondaryModalFooterProps> = ({
  cancelText,
  onCancel,
  cancelDisabled = false,
  cancelStartContent,
  confirmText,
  onConfirm,
  confirmDisabled = false,
  confirmLoading = false,
  confirmColor = 'primary',
  confirmVariant = 'solid',
  confirmStartContent,
  leftContent,
  extraActions,
  className,
  children
}) => {
  const cancelButton =
    cancelText && onCancel ? (
      <Button
        size="sm"
        variant="flat"
        radius="lg"
        startContent={cancelStartContent}
        onPress={onCancel}
        isDisabled={cancelDisabled}
        className={SECONDARY_MODAL_ACTION_CLASSNAMES.cancel}
      >
        {cancelText}
      </Button>
    ) : null

  const confirmButton =
    confirmText && onConfirm ? (
      <Button
        size="sm"
        color={confirmColor}
        variant={confirmVariant}
        radius="lg"
        startContent={confirmStartContent}
        onPress={onConfirm}
        isDisabled={confirmDisabled}
        isLoading={confirmLoading}
        className={SECONDARY_MODAL_ACTION_CLASSNAMES.confirm}
      >
        {confirmText}
      </Button>
    ) : null

  if (children !== undefined) {
    return <ModalFooter className={cn('px-6 pt-2 pb-3 gap-2', className)}>{children}</ModalFooter>
  }

  if (leftContent !== undefined) {
    return (
      <ModalFooter className={cn('px-6 pt-2 pb-3 flex items-center justify-between gap-2', className)}>
        <div className="flex flex-wrap items-center gap-3">{leftContent}</div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          {extraActions}
          {cancelButton}
          {confirmButton}
        </div>
      </ModalFooter>
    )
  }

  return (
    <ModalFooter className={cn('px-6 pt-2 pb-3 flex-wrap gap-2', className)}>
      {cancelButton}
      {extraActions}
      {confirmButton}
    </ModalFooter>
  )
}

export default SecondaryModalFooter
