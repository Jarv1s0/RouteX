import React from 'react'
import SecondaryModalCloseButton from '@renderer/components/base/secondary-modal-close'

interface DetailModalHeroHeaderProps {
  icon: React.ReactNode
  title: React.ReactNode
  badges?: React.ReactNode
  onClose: () => void
}

export const DetailModalHeroHeader: React.FC<DetailModalHeroHeaderProps> = ({
  icon,
  title,
  badges,
  onClose
}) => {
  return (
    <div className="flex flex-col gap-0 p-0 relative overflow-hidden bg-default-50/70 dark:bg-white/[0.03] border-b border-default-200/80 dark:border-white/10">
      <div className="absolute top-0 right-0 w-64 h-64 bg-primary/8 rounded-full blur-[80px] -translate-y-1/2 translate-x-1/2 pointer-events-none" />

      <SecondaryModalCloseButton onPress={onClose} className="absolute right-2.5 top-2.5 z-50" />

      <div className="flex justify-between items-center px-2 py-2 z-10 app-drag">
        <div className="flex items-center gap-3 min-w-0 flex-1 pr-10">
          <div className="w-13 h-13 rounded-[12px] bg-white dark:bg-zinc-900/75 border border-default-300/85 dark:border-white/15 shadow-[0_1px_3px_rgba(15,23,42,0.08),inset_0_1px_0_rgba(255,255,255,0.9)] dark:shadow-[0_2px_6px_rgba(0,0,0,0.32),inset_0_1px_0_rgba(255,255,255,0.08)] flex items-center justify-center shrink-0">
            {icon}
          </div>

          <div className="flex flex-col min-w-0 flex-1 gap-1.5">
            {title}
            {badges && <div className="flex items-center gap-2 flex-wrap">{badges}</div>}
          </div>
        </div>
      </div>
    </div>
  )
}

export default DetailModalHeroHeader
