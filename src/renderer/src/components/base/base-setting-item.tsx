import { Divider } from '@heroui/react'

import React from 'react'

interface Props {
  title: React.ReactNode
  actions?: React.ReactNode
  children?: React.ReactNode
  divider?: boolean
  onPress?: () => void
}

const SettingItem: React.FC<Props> = (props) => {
  const { title, actions, children, divider = false, onPress } = props

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    if (!onPress) return
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      onPress()
    }
  }

  return (
    <>
      <div className="select-text w-full">
        <div
          className={`min-h-[30px] flex justify-between items-center gap-3 pr-2 ${onPress ? 'cursor-pointer rounded-xl transition-colors hover:bg-default-100/60 dark:hover:bg-white/[0.045] px-2 -mx-2' : ''}`}
          role={onPress ? 'button' : undefined}
          tabIndex={onPress ? 0 : undefined}
          onClick={onPress}
          onKeyDown={handleKeyDown}
        >
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <h4
              className="text-sm font-medium leading-[32px] truncate"
              title={typeof title === 'string' ? title : undefined}
            >
              {title}
            </h4>
            <div className="shrink-0">{actions}</div>
          </div>
          {children}
        </div>
        {divider && <Divider className="my-2 bg-default-200/50 dark:bg-white/[0.06]" />}
      </div>
    </>
  )
}

export default SettingItem
