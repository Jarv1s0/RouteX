import React, { useState } from 'react'
import { Divider } from '@heroui/react'
import { ChevronRight } from 'lucide-react'

import SettingItem from '@renderer/components/base/base-setting-item'
import { SubPanel } from '@renderer/components/base/sub-panel'

export const getDisabledSettingTitle = (
  title: React.ReactNode,
  isDisabled: boolean
): React.ReactNode => {
  if (!isDisabled) {
    return title
  }

  return <span className="text-foreground/40">{title}</span>
}

interface CollapsibleSettingListProps {
  title: React.ReactNode
  countLabel: string
  children: React.ReactNode
  divider?: boolean
  isDisabled?: boolean
  hasError?: boolean
}

const CollapsibleSettingList: React.FC<CollapsibleSettingListProps> = ({
  title,
  countLabel,
  children,
  divider = true,
  isDisabled = false,
  hasError = false
}) => {
  const showError = !isDisabled && hasError
  const [expanded, setExpanded] = useState(showError)
  const [previousShowError, setPreviousShowError] = useState(showError)

  if (showError !== previousShowError) {
    setPreviousShowError(showError)
    if (showError) setExpanded(true)
  }

  return (
    <>
      <SettingItem
        title={getDisabledSettingTitle(title, isDisabled)}
        onPress={() => setExpanded((value) => !value)}
      >
        <div
          className={`flex items-center gap-2 text-xs ${
            showError ? 'text-danger' : isDisabled ? 'text-foreground/40' : 'text-foreground/75'
          }`}
        >
          <span>{countLabel}</span>
          <ChevronRight
            className={`text-base transition-transform duration-300 ease-out ${
              expanded ? 'rotate-90' : ''
            }`}
          />
        </div>
      </SettingItem>
      {expanded && (
        <SubPanel
          indent={false}
          className={`mt-1 mb-0 p-2 text-xs text-foreground/80 ${isDisabled ? 'opacity-70' : ''}`}
        >
          {children}
        </SubPanel>
      )}
      {divider && <Divider className="my-2 bg-default-200/50 dark:bg-white/[0.06]" />}
    </>
  )
}

export default CollapsibleSettingList
