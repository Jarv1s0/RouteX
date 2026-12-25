import clsx from 'clsx'
import React, { useState } from 'react'
import { handleKeyboardActivate } from '@renderer/utils/keyboard'

interface SidebarStatusCapsuleProps {
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>
  label: string
  isSelected: boolean
  isDisabled?: boolean
  onNavigate: () => void
  onPreload: () => void
  onValueChange: (enabled: boolean) => void | Promise<void>
}

/**
 * 顶部状态控制条内的功能开关胶囊（点击主体跳转设置页，右侧微缩开关负责启停）。
 */
const SidebarStatusCapsule: React.FC<SidebarStatusCapsuleProps> = ({
  icon: Icon,
  label,
  isSelected,
  isDisabled = false,
  onNavigate,
  onPreload,
  onValueChange
}) => {
  const [isPending, setIsPending] = useState(false)
  const switchDisabled = isDisabled || isPending

  const handleToggle = async (): Promise<void> => {
    if (switchDisabled) return

    setIsPending(true)
    try {
      await onValueChange(!isSelected)
    } finally {
      setIsPending(false)
    }
  }

  return (
    <div
      className={clsx(
        'flex h-6 items-center rounded-full transition-[background-color,color] duration-150 select-none',
        isSelected
          ? 'bg-primary/[0.06] text-primary hover:bg-primary/[0.09] dark:bg-primary/[0.12] dark:hover:bg-primary/[0.16]'
          : 'text-foreground/75 hover:bg-white/55 hover:text-foreground dark:hover:bg-white/[0.07]'
      )}
    >
      <div
        role="button"
        tabIndex={0}
        onMouseEnter={onPreload}
        onFocus={onPreload}
        onClick={onNavigate}
        onKeyDown={(event) => handleKeyboardActivate(event, onNavigate)}
        className="flex h-full items-center gap-1.5 rounded-full pl-2 pr-1 cursor-pointer text-current focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-primary"
      >
        <Icon className="text-[13.5px] shrink-0 text-current" strokeWidth={isSelected ? 2 : 1.75} />
        <span className="text-[12px] leading-none whitespace-nowrap font-medium text-current">
          {label}
        </span>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={isSelected}
        aria-label={label}
        aria-busy={isPending}
        disabled={switchDisabled}
        onClick={() => void handleToggle()}
        className={clsx(
          'group/switch relative inline-flex h-6 w-8 shrink-0 items-center justify-end rounded-full pr-[5px] transition-opacity duration-150 focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-primary',
          switchDisabled ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer',
          isPending && 'cursor-wait'
        )}
      >
        <span
          className={clsx(
            'pointer-events-none inline-flex h-[14px] w-6 items-center rounded-full p-[2px] transition-colors duration-150',
            isSelected
              ? 'bg-primary'
              : 'bg-foreground/[0.15] group-hover/switch:bg-foreground/[0.22] dark:bg-white/[0.18] dark:group-hover/switch:bg-white/[0.26]'
          )}
        >
          <span
            className={clsx(
              'block h-2.5 w-2.5 rounded-full bg-white shadow-[0_1px_2px_rgba(0,0,0,0.18)] transition-transform duration-150 ease-out',
              isSelected ? 'translate-x-2.5' : 'translate-x-0'
            )}
          />
        </span>
      </button>
    </div>
  )
}

export default SidebarStatusCapsule
