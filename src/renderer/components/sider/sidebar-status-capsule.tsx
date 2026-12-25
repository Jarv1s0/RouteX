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
    <div className="group/capsule flex h-6 items-center rounded-full transition-colors duration-150 select-none hover:bg-black/[0.045] dark:hover:bg-white/[0.07]">
      <div
        role="button"
        tabIndex={0}
        onMouseEnter={onPreload}
        onFocus={onPreload}
        onClick={onNavigate}
        onKeyDown={(event) => handleKeyboardActivate(event, onNavigate)}
        className="flex h-full items-center gap-1.5 rounded-full pl-2 pr-1 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-primary"
      >
        <Icon
          className={clsx(
            'text-[13.5px] shrink-0 transition-colors duration-150',
            isSelected
              ? 'text-primary'
              : 'text-foreground/55 group-hover/capsule:text-foreground/80'
          )}
          strokeWidth={isSelected ? 2 : 1.75}
        />
        <span
          className={clsx(
            'text-[12px] leading-none whitespace-nowrap font-medium transition-colors duration-150',
            isSelected
              ? 'text-foreground'
              : 'text-foreground/70 group-hover/capsule:text-foreground'
          )}
        >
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
          'group/switch relative inline-flex h-6 shrink-0 items-center justify-end rounded-full pl-1 pr-[5px] transition-opacity duration-150 focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-primary',
          switchDisabled ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer',
          isPending && 'cursor-wait'
        )}
      >
        <span
          className={clsx(
            'pointer-events-none inline-flex h-[14px] w-6 items-center rounded-full p-[2px] transition-colors duration-150',
            isSelected
              ? 'bg-primary shadow-[inset_0_1px_1px_rgba(0,0,0,0.12)]'
              : 'bg-black/[0.13] shadow-[inset_0_1px_1.5px_rgba(0,0,0,0.08)] group-hover/switch:bg-black/[0.2] dark:bg-white/[0.16] dark:group-hover/switch:bg-white/[0.24]'
          )}
        >
          <span
            className={clsx(
              'block h-2.5 w-2.5 rounded-full bg-white shadow-[0_1px_2px_rgba(0,0,0,0.22),0_0_0_0.5px_rgba(0,0,0,0.04)] transition-transform duration-150 ease-out',
              isSelected ? 'translate-x-2.5' : 'translate-x-0'
            )}
          />
        </span>
      </button>
    </div>
  )
}

export default SidebarStatusCapsule
