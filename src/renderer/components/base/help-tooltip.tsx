import { Button, cn, Tooltip, type TooltipProps } from '@heroui/react'
import { CircleHelp } from 'lucide-react'
import React from 'react'

type HelpTooltipBaseProps = {
  placement?: TooltipProps['placement']
  tooltipClassName?: string
  className?: string
}

export type HelpTooltipProps = HelpTooltipBaseProps &
  (
    | {
        content: string
        ariaLabel?: string
      }
    | {
        content: Exclude<React.ReactNode, string>
        ariaLabel: string
      }
  )

/**
 * 统一的轻量帮助提示图标按钮，用于设置项与表单弹窗旁的说明气泡。
 * 当 content 为纯文本时自动复用作无障碍标签，减少各处遗漏 aria-label。
 */
const HelpTooltip: React.FC<HelpTooltipProps> = ({
  content,
  ariaLabel,
  placement,
  tooltipClassName,
  className
}) => {
  const resolvedAriaLabel = ariaLabel ?? (typeof content === 'string' ? content : undefined)

  return (
    <Tooltip content={content} placement={placement} className={tooltipClassName}>
      <Button
        isIconOnly
        size="sm"
        variant="light"
        radius="full"
        aria-label={resolvedAriaLabel}
        className={cn('h-6 w-6 min-w-6 text-foreground/65 hover:text-foreground', className)}
      >
        <CircleHelp className="text-[14px]" />
      </Button>
    </Tooltip>
  )
}

export default HelpTooltip
