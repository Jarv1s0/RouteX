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
    <div className="flex flex-col gap-0 p-0 relative overflow-hidden bg-default-50/70 dark:bg-white/[0.025] border-b border-default-200/80 dark:border-white/[0.07]">
      <div className="absolute top-0 right-0 w-64 h-64 bg-primary/8 dark:bg-primary/[0.06] rounded-full blur-[80px] -translate-y-1/2 translate-x-1/2 pointer-events-none" />

      <SecondaryModalCloseButton onPress={onClose} className="absolute right-2.5 top-2.5 z-50" />

      <div className="flex justify-between items-center px-2 py-2 z-10 app-drag">
        <div className="flex items-center gap-3 min-w-0 flex-1 pr-10">
          <div className="w-13 h-13 rounded-[12px] bg-white dark:bg-[#21262E] border border-default-300/85 dark:border-white/[0.085] shadow-[0_1px_3px_rgba(15,23,42,0.08),inset_0_1px_0_rgba(255,255,255,0.9)] dark:shadow-[0_2px_8px_rgba(0,0,0,0.36),inset_0_1px_0_rgba(255,255,255,0.065)] flex items-center justify-center shrink-0">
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
