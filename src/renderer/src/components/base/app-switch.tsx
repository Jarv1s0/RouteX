import { cn, Switch as HeroSwitch, type SwitchProps } from '@heroui/react'
import React from 'react'

export interface AppSwitchProps extends SwitchProps {
  sizeVariant?: 'xs' | 'sm'
}

const SWITCH_VARIANT_CLASSES: Record<'xs' | 'sm', { wrapper: string; thumb: string }> = {
  xs: {
    wrapper: 'h-4 min-w-7 w-7',
    thumb:
      'h-3 w-3 min-w-3 max-w-3 rounded-full aspect-square flex-none translate-x-0 ms-0 -ml-[2px] group-data-[selected=true]:ms-0 group-data-[selected=true]:ml-[10px] group-data-[pressed=true]:w-3 group-data-[selected]:group-data-[pressed]:ml-[10px]'
  },
  sm: {
    wrapper: 'h-[18px] min-w-[34px] w-[34px]',
    thumb:
      'h-[14px] w-[14px] min-w-[14px] max-w-[14px] rounded-full aspect-square flex-none translate-x-0 ms-0 -ml-[2px] group-data-[selected=true]:ms-0 group-data-[selected=true]:ml-[14px] group-data-[pressed=true]:w-[14px] group-data-[selected]:group-data-[pressed]:ml-[14px]'
  }
}

const AppSwitch: React.FC<AppSwitchProps> = ({
  size = 'sm',
  sizeVariant = 'sm',
  classNames,
  ...props
}) => {
  const preset = SWITCH_VARIANT_CLASSES[sizeVariant]

  return (
    <HeroSwitch
      size={size}
      classNames={{
        ...classNames,
        wrapper: cn(preset.wrapper, classNames?.wrapper),
        thumb: cn(preset.thumb, classNames?.thumb)
      }}
      {...props}
    />
  )
}

export default AppSwitch
