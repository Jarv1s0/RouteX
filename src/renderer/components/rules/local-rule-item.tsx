import React, { memo } from 'react'
import { Button, Card, CardBody, Chip, Tooltip } from '@heroui/react'
import { FilePenLine, Trash2 } from 'lucide-react'
import { useI18n } from '@renderer/i18n'
import FlaggedName from '@renderer/components/base/flagged-name'
import AppSwitch from '@renderer/components/base/app-switch'
import { getProxyChipClassName, getProxyColor } from '@renderer/utils/proxy-colors'
import { CARD_STYLES } from '@renderer/utils/card-styles'

interface LocalRuleItemProps {
  rule: QuickRule
  effectiveTarget?: string
  index: number
  targetMissing: boolean
  finalNode?: string
  onToggle: (rule: QuickRule) => void
  onEdit: (rule: QuickRule) => void
  onDelete: (rule: QuickRule) => void
}

const LocalRuleItem: React.FC<LocalRuleItemProps> = memo(
  ({ rule, effectiveTarget, index, targetMissing, finalNode, onToggle, onEdit, onDelete }) => {
    const { t } = useI18n()
    const displayTarget = effectiveTarget ?? rule.target

    return (
      <div className="w-full pb-2">
        <Card
          shadow="sm"
          className={`group ${CARD_STYLES.MANAGEMENT_CARD} ${CARD_STYLES.MANAGEMENT_NEUTRAL} ${!rule.enabled ? 'grayscale' : ''}`}
        >
          <CardBody className="w-full py-2.5 px-4">
            <div className="flex items-center gap-2">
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
                className={`flex min-w-0 flex-1 items-center gap-3 ${!rule.enabled ? 'opacity-60 grayscale' : ''}`}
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
                    <Chip
                      size="sm"
                      variant="flat"
                      color="warning"
                      classNames={{ content: 'text-[10px] px-1' }}
                      className="h-5 flex-shrink-0"
                    >
                      no-resolve
                    </Chip>
                  )}
                </div>

                {/* 路由策略 Proxy Target */}
                <div className="flex flex-shrink-0 items-center gap-1 overflow-hidden">
                  <Tooltip
                    isDisabled={!targetMissing}
                    content={t('rules.missingTargetTooltip', {
                      target: rule.target
                    })}
                    delay={300}
                    color="warning"
                  >
                    <Chip
                      size="sm"
                      variant={targetMissing && displayTarget !== 'Proxy' ? 'bordered' : 'flat'}
                      color={
                        targetMissing && displayTarget !== 'Proxy'
                          ? 'warning'
                          : getProxyColor(displayTarget)
                      }
                      classNames={{ content: 'text-xs' }}
                      className={`max-w-[7rem] ${
                        targetMissing && displayTarget !== 'Proxy'
                          ? ''
                          : getProxyChipClassName(displayTarget)
                      }`}
                    >
                      <FlaggedName name={displayTarget} className="max-w-full text-xs" />
                    </Chip>
                  </Tooltip>
                  {targetMissing && displayTarget !== 'Proxy' && (
                    <Chip
                      size="sm"
                      variant="flat"
                      color="warning"
                      classNames={{ content: 'text-[10px] px-1' }}
                      className="h-5 flex-shrink-0"
                    >
                      {t('rules.missingTargetBadge')}
                    </Chip>
                  )}
                  {finalNode && finalNode !== displayTarget && (
                    <>
                      <span className="text-xs text-foreground/50 flex-shrink-0">→</span>
                      <Chip
                        size="sm"
                        variant="flat"
                        classNames={{ content: 'text-xs' }}
                        className="max-w-[8rem] border border-secondary/20 bg-secondary/10 text-secondary flex-shrink-0"
                      >
                        <FlaggedName name={finalNode} className="max-w-full text-xs" />
                      </Chip>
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
