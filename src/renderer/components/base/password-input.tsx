import { Input, type InputProps } from '@heroui/react'
import { useI18n } from '@renderer/i18n'
import { Eye, EyeOff } from 'lucide-react'
import React, { useState } from 'react'

export interface PasswordInputProps extends Omit<InputProps, 'type'> {
  showLabel?: string
  hideLabel?: string
}

/**
 * 带显隐切换按钮的密码/密钥输入框，统一无障碍标签、防失焦点击与眼睛图标规格。
 */
const PasswordInput: React.FC<PasswordInputProps> = ({
  showLabel,
  hideLabel,
  endContent,
  ...props
}) => {
  const { t } = useI18n()
  const [visible, setVisible] = useState(false)

  const toggleLabel = visible
    ? (hideLabel ?? t('settings.webdav.hidePassword'))
    : (showLabel ?? t('settings.webdav.showPassword'))

  const toggleButton = (
    <button
      type="button"
      aria-label={toggleLabel}
      title={toggleLabel}
      className="rounded-full p-0.5 text-foreground/60 transition-colors hover:bg-default-200/70 dark:hover:bg-white/10 hover:text-foreground focus:outline-none"
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => setVisible((prev) => !prev)}
    >
      {visible ? <EyeOff className="text-[14px]" /> : <Eye className="text-[14px]" />}
    </button>
  )

  return (
    <Input
      type={visible ? 'text' : 'password'}
      endContent={
        endContent ? (
          <div className="flex items-center gap-1">
            {endContent}
            {toggleButton}
          </div>
        ) : (
          toggleButton
        )
      }
      {...props}
    />
  )
}

export default PasswordInput
