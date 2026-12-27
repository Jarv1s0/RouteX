import { Button, type ButtonProps } from '@heroui/react'
import clsx from 'clsx'
import React from 'react'

const SETTING_BUTTON_BASE = 'h-7 min-w-0 px-3 text-xs font-medium'
const SETTING_BUTTON_NEUTRAL =
  'bg-default-200/65 text-foreground/85 hover:bg-default-300/70 hover:text-foreground dark:bg-white/[0.08] dark:hover:bg-white/[0.13]'
const SETTING_BUTTON_PRIMARY =
  'bg-primary/[0.11] text-primary hover:bg-primary/[0.17] dark:bg-primary/[0.18] dark:text-primary-600 dark:hover:bg-primary/[0.24]'

const SettingButton: React.FC<ButtonProps> = ({
  size = 'sm',
  variant = 'flat',
  radius = 'full',
  color,
  className,
  ...props
}) => {
  const isNeutral = !color || color === 'default'
  const isPrimary = color === 'primary'

  return (
    <Button
      size={size}
      variant={variant}
      radius={radius}
      color={isPrimary ? undefined : color}
      className={clsx(
        SETTING_BUTTON_BASE,
        isNeutral && SETTING_BUTTON_NEUTRAL,
        isPrimary && SETTING_BUTTON_PRIMARY,
        className
      )}
      {...props}
    />
  )
}

export default SettingButton
