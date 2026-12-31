import React from 'react'

interface Props {
  icon: React.ReactNode
  title: string
  description?: string
  action?: React.ReactNode
  compact?: boolean
}

const EmptyState: React.FC<Props> = ({ icon, title, description, action, compact = false }) => {
  return (
    <div
      className={`flex-1 h-full w-full flex justify-center items-center ${
        compact ? 'px-4 py-6' : 'px-6 pb-10 pt-6'
      }`}
    >
      <div className="flex flex-col items-center gap-3 animate-fade-in-up text-center">
        <div
          className={`flex items-center justify-center border border-default-200/70 bg-white/65 text-foreground/55 shadow-[0_1px_2px_rgba(0,0,0,0.04)] dark:border-white/[0.08] dark:bg-white/[0.045] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] ${
            compact
              ? 'h-10 w-10 rounded-xl [&_svg]:h-4 [&_svg]:w-4 [&_svg]:stroke-[1.75]'
              : 'h-12 w-12 rounded-2xl [&_svg]:h-5 [&_svg]:w-5 [&_svg]:stroke-[1.75]'
          }`}
        >
          {icon}
        </div>
        <div className="flex flex-col items-center gap-1">
          <h3
            className={`${
              compact ? 'text-xs' : 'text-sm'
            } font-medium text-foreground/80 tracking-[-0.01em]`}
          >
            {title}
          </h3>
          {description && (
            <p className="max-w-[300px] text-xs leading-relaxed text-foreground/55">
              {description}
            </p>
          )}
        </div>
        {action && <div className="pt-1">{action}</div>}
      </div>
    </div>
  )
}

export default EmptyState
