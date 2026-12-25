import { cn } from '@heroui/react'
import { CARD_STYLES } from '@renderer/utils/card-styles'
import React from 'react'

interface SubPanelProps {
  children: React.ReactNode
  className?: string
  contentClassName?: string
  indent?: boolean
}

/**
 * 设置页内的次级展开面板容器，统一内嵌子配置区的背景、边框与缩进层级。
 */
export const SubPanel: React.FC<SubPanelProps> = ({
  children,
  className,
  contentClassName,
  indent = true
}) => (
  <div className={cn('text-sm text-foreground/85 p-3 mt-2 mb-4', CARD_STYLES.SUB_PANEL, className)}>
    {indent ? <div className={cn('ml-2', contentClassName)}>{children}</div> : children}
  </div>
)

interface SubListPanelProps {
  children: React.ReactNode
  className?: string
  contentClassName?: string
  indent?: boolean
}

/**
 * 次级面板内的列表编辑容器，统一 EditableList 等嵌套表单的浅底色与间距。
 */
export const SubListPanel: React.FC<SubListPanelProps> = ({
  children,
  className,
  contentClassName,
  indent = false
}) => (
  <div
    className={cn(
      'text-xs text-foreground/75 p-2 mt-1 mb-0 [&>div]:!mt-0',
      CARD_STYLES.SUB_LIST_PANEL,
      className
    )}
  >
    {indent ? <div className={cn('ml-6', contentClassName)}>{children}</div> : children}
  </div>
)
