import { Modal, ModalContent, ModalHeader, type ModalProps } from '@heroui/react'
import React from 'react'
import SecondaryModalCloseButton from '@renderer/components/base/secondary-modal-close'
import { useMainPaneModalContentStyle } from '@renderer/hooks/use-main-pane-modal-style'
import {
  createSecondaryModalClassNames,
  SECONDARY_MODAL_HEADER_CLASSNAME,
  SECONDARY_MODAL_MOTION_PROPS
} from '@renderer/utils/modal-styles'
import { MODAL_SETTING_HEADER_CLASSNAME } from '@renderer/components/base/modal-setting-section'

interface BaseModalProps {
  isOpen?: boolean
  onClose: () => void
  size?: ModalProps['size']
  maxWidthPx?: number | null
  viewportPaddingPx?: number
  classNames?: ModalProps['classNames']
  contentClassName?: string
  isDismissable?: boolean
  isKeyboardDismissDisabled?: boolean
  scrollBehavior?: ModalProps['scrollBehavior']
  placement?: ModalProps['placement']
  zIndexClassName?: string
  motionProps?: ModalProps['motionProps']
  ariaLabel?: string
  children: React.ReactNode | ((onClose: () => void) => React.ReactNode)
}

export const BaseModal: React.FC<BaseModalProps> = ({
  isOpen = true,
  onClose,
  size = 'md',
  maxWidthPx,
  viewportPaddingPx,
  classNames,
  contentClassName,
  isDismissable,
  isKeyboardDismissDisabled,
  scrollBehavior = 'inside',
  placement,
  zIndexClassName,
  motionProps = SECONDARY_MODAL_MOTION_PROPS,
  ariaLabel,
  children
}) => {
  const mainPaneStyle = useMainPaneModalContentStyle(
    maxWidthPx ?? undefined,
    viewportPaddingPx
  )

  return (
    <Modal
      backdrop="blur"
      hideCloseButton
      isOpen={isOpen}
      size={size}
      placement={placement}
      aria-label={ariaLabel}
      isDismissable={isDismissable}
      isKeyboardDismissDisabled={isKeyboardDismissDisabled}
      scrollBehavior={scrollBehavior}
      motionProps={motionProps}
      classNames={createSecondaryModalClassNames(
        {
          ...classNames,
          wrapper: zIndexClassName ?? classNames?.wrapper
        },
        { fullViewport: maxWidthPx === null }
      )}
      onOpenChange={(open) => {
        if (!open) {
          onClose()
        }
      }}
    >
      <ModalContent
        className={contentClassName}
        style={maxWidthPx === null ? undefined : mainPaneStyle}
      >
        {(closeModal) => (typeof children === 'function' ? children(closeModal) : children)}
      </ModalContent>
    </Modal>
  )
}

interface BaseModalHeaderProps {
  title: React.ReactNode
  subtitle?: React.ReactNode
  actions?: React.ReactNode
  onClose?: () => void
  variant?: 'default' | 'compact'
  className?: string
}

export const BaseModalHeader: React.FC<BaseModalHeaderProps> = ({
  title,
  subtitle,
  actions,
  onClose,
  variant = 'default',
  className
}) => {
  const baseHeaderClass =
    variant === 'compact' ? MODAL_SETTING_HEADER_CLASSNAME : SECONDARY_MODAL_HEADER_CLASSNAME

  return (
    <ModalHeader className={[baseHeaderClass, className].filter(Boolean).join(' ')}>
      <div
        className={
          subtitle
            ? 'min-w-0 flex-1 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5'
            : 'min-w-0 flex-1'
        }
      >
        <div
          className={
            typeof title === 'string'
              ? subtitle
                ? 'max-w-full shrink-0 truncate'
                : 'truncate'
              : 'min-w-0'
          }
        >
          {title}
        </div>
        {subtitle && (
          <div className="min-w-0 text-xs font-normal text-foreground/65">{subtitle}</div>
        )}
      </div>
      {(actions || onClose) && (
        <div className="flex shrink-0 items-center gap-1.5 app-nodrag">
          {actions}
          {onClose && <SecondaryModalCloseButton onPress={onClose} />}
        </div>
      )}
    </ModalHeader>
  )
}

export default BaseModal
