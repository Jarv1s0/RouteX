import React, { useState } from 'react'
import { Button, Input, Popover, PopoverContent, PopoverTrigger } from '@heroui/react'
import { IoClose, IoCloseCircle, IoFunnelOutline, IoSearchOutline } from 'react-icons/io5'
import { CARD_STYLES } from '@renderer/utils/card-styles'
import { useI18n } from '@renderer/i18n'

export type FilterTone = 'default' | 'warning' | 'danger'

export interface ToolbarFilterOption {
  key: string
  label: string
  count?: number
  active: boolean
  tone?: FilterTone
  onSelect: () => void
}

export interface ToolbarFilterGroup {
  key: string
  title: string
  options: ToolbarFilterOption[]
}

export interface ToolbarFilterActiveChip {
  key: string
  label: string
  tone?: FilterTone
  onRemove: () => void
}

interface ToolbarFilterInputProps {
  value: string
  onValueChange: (value: string) => void
  placeholder?: string
  title?: string
  ariaLabel?: string
  isInvalid?: boolean
  startIcon?: React.ReactNode
  countLabel?: React.ReactNode
  activeChips?: ToolbarFilterActiveChip[]
  filterGroups?: ToolbarFilterGroup[]
  onResetFilters?: () => void
  extraEndContent?: React.ReactNode
  className?: string
  inputWrapperClassName?: string
}

const CHIP_TONE_CLASSES: Record<FilterTone, string> = {
  default: 'bg-primary/14 text-primary border-primary/25 dark:bg-primary/20 dark:border-primary/35',
  warning: 'bg-warning/15 text-warning-700 dark:text-warning border-warning/30',
  danger: 'bg-danger/15 text-danger border-danger/30'
}

const OPTION_ACTIVE_TONE_CLASSES: Record<FilterTone, string> = {
  default: CARD_STYLES.FILTER_PILL_ACTIVE,
  warning: 'bg-warning/15 text-warning-700 dark:text-warning border-warning/35',
  danger: 'bg-danger/15 text-danger border-danger/35'
}

/**
 * 通用单行工具栏复合筛选区：搜索输入框内置计数，外侧紧邻完整展示的激活筛选胶囊与漏斗浮层。
 */
const ToolbarFilterInput: React.FC<ToolbarFilterInputProps> = ({
  value,
  onValueChange,
  placeholder,
  title,
  ariaLabel,
  isInvalid = false,
  startIcon,
  countLabel,
  activeChips = [],
  filterGroups = [],
  onResetFilters,
  extraEndContent,
  className = 'flex-1 min-w-fit',
  inputWrapperClassName = ''
}) => {
  const { t } = useI18n()
  const [isFilterOpen, setIsFilterOpen] = useState(false)
  const hasActiveFilters = activeChips.length > 0

  return (
    <div className={`flex items-center gap-1.5 ${className}`}>
      <Input
        variant="flat"
        size="sm"
        value={value}
        placeholder={placeholder}
        title={title}
        aria-label={ariaLabel ?? placeholder}
        isInvalid={isInvalid}
        onValueChange={onValueChange}
        className="flex-1 min-w-[110px]"
        classNames={{
          ...CARD_STYLES.GLASS_INPUT,
          innerWrapper: `${CARD_STYLES.GLASS_INPUT.innerWrapper} gap-1.5`,
          input: `${CARD_STYLES.GLASS_INPUT.input} min-w-[48px]`,
          inputWrapper: `${CARD_STYLES.GLASS_INPUT.inputWrapper} pr-2 ${
            isInvalid ? '!border-danger ring-1 ring-danger/40' : ''
          } ${inputWrapperClassName}`
        }}
        startContent={
          startIcon ?? <IoSearchOutline className="text-foreground/60 text-sm shrink-0" />
        }
        endContent={
          <div className="flex items-center gap-1 shrink-0">
            {value !== '' && (
              <Button
                size="sm"
                isIconOnly
                variant="light"
                aria-label={t('common.clearSearch')}
                className="min-w-6 w-6 h-6 rounded-full text-foreground/60 hover:text-foreground"
                onPress={() => onValueChange('')}
              >
                <IoCloseCircle className="text-base" />
              </Button>
            )}
            {countLabel !== undefined && countLabel !== null && (
              <span className="text-[11px] font-mono text-foreground/60 tabular-nums whitespace-nowrap select-none px-0.5">
                {countLabel}
              </span>
            )}
            {extraEndContent}
          </div>
        }
      />

      {activeChips.map((chip) => (
        <span
          key={chip.key}
          className={`inline-flex items-center gap-1 h-7 pl-2.5 pr-1.5 rounded-full text-xs font-medium border whitespace-nowrap shrink-0 ${
            CHIP_TONE_CLASSES[chip.tone ?? 'default']
          }`}
        >
          <span>{chip.label}</span>
          <button
            type="button"
            aria-label={`${t('common.close')} ${chip.label}`}
            onClick={chip.onRemove}
            className="p-0.5 rounded-full hover:bg-black/10 dark:hover:bg-white/15 transition-colors cursor-pointer"
          >
            <IoClose className="text-xs" />
          </button>
        </span>
      ))}

      {filterGroups.length > 0 && (
        <Popover
          isOpen={isFilterOpen}
          onOpenChange={setIsFilterOpen}
          placement="bottom-end"
          offset={8}
          classNames={{
            content: `${CARD_STYLES.GLASS_POPOVER} p-3 w-[280px] max-w-[calc(100vw-32px)]`
          }}
        >
          <PopoverTrigger>
            <Button
              size="sm"
              isIconOnly
              variant="light"
              aria-label={t('common.quickFilters')}
              title={t('common.quickFilters')}
              className={`min-w-8 w-8 h-8 shrink-0 ${CARD_STYLES.GLASS_TOOLBAR_BUTTON} transition-colors ${
                hasActiveFilters
                  ? 'text-primary bg-primary/10'
                  : 'text-foreground/80 hover:text-foreground hover:bg-default-200/50 dark:hover:bg-white/10'
              }`}
            >
              <IoFunnelOutline size={16} className="[&_path]:[stroke-width:44]" />
            </Button>
          </PopoverTrigger>
          <PopoverContent>
            <div className="w-full flex flex-col gap-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-foreground/85">
                  {t('common.quickFilters')}
                </span>
                {hasActiveFilters && onResetFilters && (
                  <button
                    type="button"
                    onClick={onResetFilters}
                    className="text-[11px] font-medium text-primary hover:underline cursor-pointer"
                  >
                    {t('common.clearFilters')}
                  </button>
                )}
              </div>
              {filterGroups.map((group) => (
                <div key={group.key} className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-medium text-foreground/60">{group.title}</span>
                  <div className="flex flex-wrap gap-1.5">
                    {group.options.map((option) => {
                      const activeClass = OPTION_ACTIVE_TONE_CLASSES[option.tone ?? 'default']
                      const emptyDimClass = option.count === 0 && !option.active ? 'opacity-50' : ''
                      return (
                        <button
                          key={option.key}
                          type="button"
                          aria-pressed={option.active}
                          onClick={option.onSelect}
                          className={`${CARD_STYLES.FILTER_PILL_BASE} inline-flex items-center gap-1 ${
                            option.active ? activeClass : CARD_STYLES.FILTER_PILL_INACTIVE
                          } ${emptyDimClass}`}
                        >
                          <span>{option.label}</span>
                          {option.count !== undefined && (
                            <span className="text-[10px] font-mono tabular-nums opacity-70">
                              {option.count}
                            </span>
                          )}
                        </button>
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>
          </PopoverContent>
        </Popover>
      )}
    </div>
  )
}

export default ToolbarFilterInput
