import React, { memo } from 'react'
import { Button, Card, CardBody, Tooltip } from '@heroui/react'
import { FilePenLine, GripVertical, Trash2 } from 'lucide-react'
import { useI18n } from '@renderer/i18n'
import FlaggedName from '@renderer/components/base/flagged-name'
import AppSwitch from '@renderer/components/base/app-switch'
import { useSortableCard } from '@renderer/hooks/use-sortable-card'
import { getRuleFinalNodeBadgeClass, getRuleTargetBadgeClass } from '@renderer/utils/proxy-colors'
import { CARD_STYLES } from '@renderer/utils/card-styles'

interface LocalRuleItemProps {
  rule: QuickRule
  effectiveTarget?: string
  index: number
  targetMissing: boolean
  finalNode?: string
  sortable?: boolean
  onToggle: (rule: QuickRule) => void
  onEdit: (rule: QuickRule) => void
  onDelete: (rule: QuickRule) => void
}

const LocalRuleItem: React.FC<LocalRuleItemProps> = memo(
  ({
    rule,
    effectiveTarget,
    index,
    targetMissing,
    finalNode,
    sortable = false,
    onToggle,
    onEdit,
    onDelete
  }) => {
    const { t } = useI18n()
    const displayTarget = effectiveTarget ?? rule.target
    const { attributes, listeners, setNodeRef, wrapperStyle, isDragging } = useSortableCard({
      id: rule.id
    })

    return (
      <div
        ref={sortable ? setNodeRef : undefined}
        style={sortable ? wrapperStyle : undefined}
        className="w-full pb-2"
      >
        <Card
          shadow="sm"
          className={`group ${CARD_STYLES.MANAGEMENT_CARD} ${CARD_STYLES.MANAGEMENT_NEUTRAL} ${!rule.enabled ? 'grayscale' : ''} ${
            isDragging ? 'ring-1 ring-primary/40 shadow-lg' : ''
          }`}
        >
          <CardBody className="w-full py-2.5 px-4">
            <div className="flex items-center gap-2">
              {sortable && (
                <button
                  type="button"
                  aria-label={t('rules.dragHandle')}
                  title={t('rules.dragHandle')}
                  {...attributes}
                  {...listeners}
                  className="inline-flex h-6 w-4 -ml-1.5 shrink-0 cursor-grab items-center justify-center rounded text-foreground/30 transition-colors hover:text-foreground/70 group-hover:text-foreground/50 active:cursor-grabbing"
                >
                  <GripVertical className="text-[14px]" />
                </button>
              )}
              {/* 开关 和 序号 */}
              <AppSwitch
                size="sm"
                sizeVariant="xs"
                isSelected={rule.enabled}
                onValueChange={() => onToggle(rule)}
              />
              <span
                className={`w-6 flex-shrink-0 text-right text-xs tabular-nums text-foreground/65 ${!rule.enabled ? 'line-through' : ''}`}
              >
                {index + 1}.
              </span>

              <div
                className={`flex min-w-0 flex-1 items-center gap-3 ${!rule.enabled ? 'opacity-60' : ''}`}
              >
                {/* 定宽类型列 + 左对齐内容 */}
                <div className="w-[116px] flex-shrink-0">
                  <span className={CARD_STYLES.MANAGEMENT_TYPE_BADGE}>
                    {rule.type}
                  </span>
                </div>

                <div className="flex min-w-0 flex-1 items-center gap-1.5">
                  <span className="truncate text-sm font-medium" title={rule.value}>
                    {rule.value}
                  </span>
                  {rule.noResolve && (
                    <span className="inline-flex shrink-0 items-center rounded-md bg-warning/10 px-1.5 py-0.5 text-[10px] font-medium text-warning-700 dark:text-warning-400">
                      no-resolve
                    </span>
                  )}
                </div>

                {/* 路由策略 Proxy Target */}
                <div className="flex flex-shrink-0 items-center gap-1.5 overflow-hidden">
                  <Tooltip
                    isDisabled={!targetMissing}
                    content={t('rules.missingTargetTooltip', {
                      target: rule.target
                    })}
                    delay={300}
                    color="warning"
                  >
                    <span
                      className={
                        targetMissing && displayTarget !== 'Proxy'
                          ? 'inline-flex max-w-[7.5rem] items-center gap-1 rounded-md bg-warning/12 px-2 py-0.5 text-warning-700 dark:text-warning-400'
                          : `${getRuleTargetBadgeClass(displayTarget)} max-w-[7.5rem]`
                      }
                    >
                      <FlaggedName
                        name={displayTarget}
                        className="max-w-full text-xs leading-4 font-medium"
                      />
                    </span>
                  </Tooltip>
                  {targetMissing && displayTarget !== 'Proxy' && (
                    <span className="inline-flex shrink-0 items-center rounded-md bg-warning/10 px-1.5 py-0.5 text-[10px] font-medium text-warning-700 dark:text-warning-400">
                      {t('rules.missingTargetBadge')}
                    </span>
                  )}
                  {finalNode && finalNode !== displayTarget && (
                    <>
                      <span className="text-[11px] text-foreground/45 flex-shrink-0">→</span>
                      <span
                        className={`${getRuleFinalNodeBadgeClass(finalNode)} max-w-[8.5rem] flex-shrink-0`}
                      >
                        <FlaggedName
                          name={finalNode}
                          className="max-w-full text-xs leading-4 font-medium"
                        />
                      </span>
                    </>
                  )}
                </div>
              </div>

              {/* 操作按钮组：默认浅灰，悬停行时显现，删除悬停变红 */}
              <div className="ml-2 flex items-center flex-shrink-0 gap-1 pr-1 opacity-55 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                <Tooltip content={t('page.rules.edit')} delay={500}>
                  <Button
                    isIconOnly
                    size="sm"
                    variant="light"
                    aria-label={t('page.rules.edit')}
                    className="min-w-8 w-8 h-8 text-foreground/65 hover:text-foreground"
                    onPress={() => onEdit(rule)}
                  >
                    <FilePenLine className="text-[14px]" />
                  </Button>
                </Tooltip>

                <Tooltip content={t('page.rules.delete')} delay={500} color="danger">
                  <Button
                    isIconOnly
                    size="sm"
                    variant="light"
                    aria-label={t('page.rules.delete')}
                    className="min-w-8 w-8 h-8 text-foreground/65 hover:bg-danger/10 hover:text-danger"
                    onPress={() => onDelete(rule)}
                  >
                    <Trash2 className="text-[14px]" />
                  </Button>
                </Tooltip>
              </div>
            </div>
          </CardBody>
        </Card>
      </div>
    )
  }
)

LocalRuleItem.displayName = 'LocalRuleItem'

export default LocalRuleItem
