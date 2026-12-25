import React from 'react'

interface Props {
  icon: React.ReactNode
  title: string
  description?: string
  compact?: boolean
}

const EmptyState: React.FC<Props> = ({ icon, title, description, compact = false }) => {
  return (
    <div className="h-full w-full flex justify-center items-center">
      <div className="flex flex-col items-center gap-3 animate-fade-in-up">
        {/* 圆形发光背景，与应用玻璃拟态风格统一 */}
        <div
          className={`relative flex items-center justify-center rounded-full bg-gradient-to-br from-default-100/80 to-default-200/40 dark:from-[#212630]/80 dark:to-[#181C23]/60 border border-default-200/50 dark:border-white/[0.07] shadow-inner dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-sm ${
            compact ? 'h-14 w-14' : 'h-24 w-24'
          }`}
        >
          {/* 外圈柔和光晕 */}
          <div className="absolute inset-0 rounded-full bg-primary/5 dark:bg-primary/10 blur-sm" />
          <div className={`relative text-foreground/50 ${compact ? 'text-[24px]' : 'text-[40px]'}`}>
            {icon}
          </div>
        </div>
        <div className="flex flex-col items-center gap-1">
          <h3 className={`${compact ? 'text-sm' : 'text-base'} font-semibold text-foreground/80`}>
            {title}
          </h3>
          {description && <p className="text-sm text-foreground/65">{description}</p>}
        </div>
      </div>
    </div>
  )
}

export default EmptyState
