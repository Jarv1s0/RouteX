import React from 'react'
import { ModalHeader, ModalBody, ModalFooter, Button, Code } from '@heroui/react'
import BaseModal from '@renderer/components/base/base-modal'
import { CircleAlert, CircleCheck, Copy, Info, TriangleAlert } from 'lucide-react'
import { CARD_STYLES } from '@renderer/utils/card-styles'
import { useCopyFeedback } from '@renderer/hooks/use-copy-feedback'
import { useI18n } from '@renderer/i18n'
import type { DialogDetails, DialogType } from './global-dialog-modal'

const DIALOG_UI: Record<
  DialogType,
  {
    buttonColor: 'danger' | 'warning' | 'primary'
    borderClass: string
    icon: React.ReactNode
    titleClass: string
  }
> = {
  error: {
    buttonColor: 'danger',
    borderClass: 'border-danger/20',
    icon: <CircleAlert className="w-6 h-6 shrink-0" />,
    titleClass: 'text-danger'
  },
  warning: {
    buttonColor: 'warning',
    borderClass: 'border-warning/20',
    icon: <TriangleAlert className="w-6 h-6 shrink-0" />,
    titleClass: 'text-warning'
  },
  success: {
    buttonColor: 'primary',
    borderClass: 'border-success/20',
    icon: <CircleCheck className="w-6 h-6 shrink-0" />,
    titleClass: 'text-success'
  },
  info: {
    buttonColor: 'primary',
    borderClass: 'border-primary/20',
    icon: <Info className="w-6 h-6 shrink-0" />,
    titleClass: 'text-primary'
  }
}

interface GlobalDialogContentProps {
  isOpen: boolean
  details: DialogDetails
  onClose: () => void
}

const GlobalDialogContent: React.FC<GlobalDialogContentProps> = ({ isOpen, details, onClose }) => {
  const { t } = useI18n()
  const { isCopied: checkCopied, copy, reset } = useCopyFeedback({
    timeoutMs: 2000,
    onError: (err) => console.error('Failed to copy functionality', err)
  })
  const isCopied = checkCopied()

  const handleClose = (): void => {
    reset()
    onClose()
  }

  const handleCopy = (): Promise<boolean> => copy(details.content)

  const dialogUi = DIALOG_UI[details.type]

  return (
    <BaseModal
      isOpen={isOpen}
      onClose={handleClose}
      placement="center"
      maxWidthPx={null}
      zIndexClassName="z-[10001]"
      classNames={{
        base: `${CARD_STYLES.GLASS_CARD} ${dialogUi.borderClass}`
      }}
      motionProps={{
        variants: {
          enter: { scale: 1, opacity: 1, transition: { duration: 0.3, ease: 'easeOut' } },
          exit: { scale: 0.95, opacity: 0, transition: { duration: 0.2, ease: 'easeIn' } }
        }
      }}
    >
      <ModalHeader className={`flex gap-2 items-center min-w-0 px-6 pt-4 pb-2 ${dialogUi.titleClass}`}>
        {dialogUi.icon}
        <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">{details.title}</span>
      </ModalHeader>
      <ModalBody className="px-6 pt-1 pb-2">
        <div className="max-h-[300px] min-w-0 overflow-y-auto overflow-x-hidden p-2 bg-default-100/50 dark:bg-[#171A21]/85 rounded-xl border border-default-200/60 dark:border-white/[0.065]">
          <Code className="block w-full max-w-full whitespace-pre-wrap break-all bg-transparent shadow-none text-foreground/85">
            {details.content}
          </Code>
        </div>
      </ModalBody>
      <ModalFooter className="px-6 pt-2 pb-3 gap-2">
        <Button
          size="sm"
          radius="lg"
          variant="light"
          onPress={() => void handleCopy()}
          className="h-8 px-4 font-medium text-foreground/75"
          startContent={!isCopied && <Copy className="text-base" />}
        >
          {isCopied ? t('common.copied') : t('common.copy')}
        </Button>
        <Button
          size="sm"
          radius="lg"
          color={dialogUi.buttonColor}
          variant="light"
          onPress={handleClose}
          className="h-8 px-4 font-medium"
        >
          {t('common.close')}
        </Button>
      </ModalFooter>
    </BaseModal>
  )
}

export default GlobalDialogContent
