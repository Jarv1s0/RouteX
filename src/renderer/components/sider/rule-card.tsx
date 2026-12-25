import { Button, Tooltip } from '@heroui/react'
import { GitBranch, RotateCw } from 'lucide-react'
import React from 'react'
import { useLocation } from 'react-router-dom'
import { CARD_STYLES } from '@renderer/utils/card-styles'
import { navigateSidebarRoute, preloadSidebarRoute } from '@renderer/routes'
import { useI18n } from '@renderer/i18n'
import { handleKeyboardActivate } from '@renderer/utils/keyboard'
import { useRuleCardCounts } from '@renderer/hooks/use-rule-card-counts'

interface Props {
  iconOnly?: boolean
  compact?: boolean
  className?: string
}

const RuleCard: React.FC<Props> = (props) => {
  const { iconOnly, compact, className = '' } = props
  const { t } = useI18n()
  const location = useLocation()
  const match = location.pathname.includes('/rules')
  const { displayCounts, updating, hasUpdatableProviders, updateAll } = useRuleCardCounts(match)

  const handleNavigate = (): void => {
    navigateSidebarRoute('/rules')
  }
  const handlePreload = (): void => {
    preloadSidebarRoute('/rules')
  }

  if (iconOnly) {
    return (
      <div className={`flex justify-center`}>
        <Tooltip content={t('sidebar.rules')} placement="right">
          <Button
            size="sm"
            isIconOnly
            aria-label={t('sidebar.rules')}
            color={match ? 'primary' : 'default'}
            variant={match ? 'solid' : 'light'}
            onFocus={handlePreload}
            onMouseEnter={handlePreload}
            onPress={handleNavigate}
          >
            <GitBranch className="text-[16px]" />
          </Button>
        </Tooltip>
      </div>
    )
  }

  return (
    <div
      role="button"
      tabIndex={0}
      className={`rule-card flex min-h-0 flex-col ${compact ? 'justify-between gap-1.5 px-3 py-2' : 'gap-1.5 p-2 px-3'} ${className} rounded-xl cursor-pointer group ${
        match ? CARD_STYLES.SIDEBAR_ACTIVE : CARD_STYLES.SIDEBAR_ITEM
      }`}
      onMouseEnter={handlePreload}
      onClick={handleNavigate}
      onKeyDown={(event) => handleKeyboardActivate(event, handleNavigate)}
    >
      <div className="flex items-center justify-between h-7">
        <div className="flex items-center gap-1.5 flex-1 transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none">
          <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center">
            <GitBranch
              className={`text-[16px] transition-all duration-150 group-hover:scale-110 ${
                match ? 'text-primary' : 'text-foreground/85 group-hover:text-primary'
              }`}
            />
          </span>
          <h3
            className={`${compact ? 'text-[13px]' : 'text-sm'} font-semibold transition-colors text-foreground group-hover:text-foreground`}
          >
            {t('sidebar.rules')}
          </h3>
        </div>
        <div
          className="flex shrink-0 items-center gap-1 opacity-60 group-hover:opacity-100 transition-opacity"
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
        >
          <Button
            isIconOnly
            size="sm"
            aria-label={t('common.updateAll')}
            title={t('common.updateAll')}
            className={`${compact ? 'w-5 h-5' : 'w-6 h-6'} min-w-0`}
            variant="light"
            isDisabled={updating || !hasUpdatableProviders}
            onPress={updateAll}
          >
            <RotateCw
              className={`${compact ? 'text-[13px]' : 'text-[14px]'} ${updating ? 'animate-spin' : ''}`}
            />
          </Button>
        </div>
      </div>
      <div
        className={`flex justify-between items-center ${compact ? 'text-[10px]' : 'text-[11px]'} text-foreground/75 px-0.5`}
      >
        <span>{displayCounts.providerText}</span>
        <span>{displayCounts.ruleText}</span>
      </div>
    </div>
  )
}

export default RuleCard
