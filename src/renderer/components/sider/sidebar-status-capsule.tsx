import clsx from 'clsx'
import React, { useState } from 'react'

interface SidebarStatusCapsuleProps {
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>
  label: string
  isSelected: boolean
  isDisabled?: boolean
  onValueChange: (enabled: boolean) => void | Promise<void>
}

/**
 * 顶部状态控制条内的功能开关胶囊（整块点击切换启停，使用无描边浅主色底与主色图标表达开启态）。
 */
const SidebarStatusCapsule: React.FC<SidebarStatusCapsuleProps> = ({
  icon: Icon,
  label,
  isSelected,
  isDisabled = false,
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
    <button
      type="button"
      role="switch"
      aria-checked={isSelected}
      aria-label={label}
      aria-busy={isPending}
      disabled={switchDisabled}
      onClick={() => void handleToggle()}
      className={clsx(
        'group/capsule inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-[12px] font-medium leading-none whitespace-nowrap select-none transition-[background-color,border-color,color,transform,opacity] duration-150 ease-out active:scale-[0.97] motion-reduce:transform-none motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-primary',
        isSelected
          ? 'border-transparent bg-primary/[0.11] text-foreground/90 hover:bg-primary/[0.16] dark:border-primary/28 dark:bg-primary/[0.18] dark:text-foreground dark:hover:bg-primary/[0.24] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
          : 'border-transparent bg-transparent text-foreground/65 hover:bg-black/[0.045] hover:text-foreground/90 dark:hover:bg-white/[0.075] dark:hover:text-foreground',
        switchDisabled ? 'opacity-45 cursor-not-allowed active:scale-100' : 'cursor-pointer',
        isPending && 'cursor-wait'
      )}
    >
      <Icon
        className={clsx(
          'text-[13.5px] shrink-0 transition-colors duration-150',
          isSelected
            ? 'text-primary dark:text-primary-600'
            : 'text-foreground/55 group-hover/capsule:text-foreground/80'
        )}
        strokeWidth={isSelected ? 2 : 1.75}
      />
      <span>{label}</span>
    </button>
  )
}

export default SidebarStatusCapsule
