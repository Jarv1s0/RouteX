import React, { useCallback, useState } from 'react'
import { Chip } from '@heroui/react'
import { List } from 'lucide-react'
import EmptyState from '@renderer/components/base/empty-state'
import ConfirmModal from '@renderer/components/base/base-confirm'
import QuickRuleEditorModal from '@renderer/components/rules/quick-rule-editor-modal'
import LocalRuleItem from '@renderer/components/rules/local-rule-item'
import { mihomoToggleRuleDisabled } from '@renderer/api/mihomo'
import { removeQuickRule, updateQuickRule } from '@renderer/api/quick-rules'
import { notifyError } from '@renderer/utils/notify'
import { resolveFinalProxyNode } from '@renderer/utils/proxy-groups'
import { useI18n } from '@renderer/i18n'
import type { KeyedMutator } from 'swr'

const formatQuickRule = (
  rule: Pick<QuickRule, 'type' | 'value' | 'target' | 'noResolve'>
): string => {
  let text = `${rule.type},${rule.value},${rule.target}`
  if (rule.noResolve) {
    text += ',no-resolve'
  }
  return text
}

interface LocalRulesTabProps {
  profileId: string
  quickRulesData: QuickRuleProfileConfig | undefined
  filteredQuickRules: QuickRule[]
  missingRuleTargetIds: Set<string>
  runtimeRuleTargets: Set<string>
  groups: ControllerMixedGroup[]
  deferredFilter: string
  isQuickRuleModalOpen: boolean
  editingQuickRule: QuickRule | null
  onOpenEditQuickRule: (rule: QuickRule) => void
  onCloseQuickRuleModal: () => void
  mutateQuickRules: KeyedMutator<QuickRuleProfileConfig>
  mutateRules: () => Promise<unknown> | unknown
}

const LocalRulesTab: React.FC<LocalRulesTabProps> = ({
  profileId,
  quickRulesData,
  filteredQuickRules,
  missingRuleTargetIds,
  runtimeRuleTargets,
  groups,
  deferredFilter,
  isQuickRuleModalOpen,
  editingQuickRule,
  onOpenEditQuickRule,
  onCloseQuickRuleModal,
  mutateQuickRules,
  mutateRules
}) => {
  const { t } = useI18n()
  const [pendingDeleteQuickRule, setPendingDeleteQuickRule] = useState<QuickRule | null>(null)

  const getQuickRuleRuntimeIndex = useCallback(
    (targetRule: QuickRule): number | null => {
      if (quickRulesData?.enabled === false) {
        return null
      }

      let runtimeIndex = 0
      for (const rule of quickRulesData?.rules ?? []) {
        if (!runtimeRuleTargets.has(rule.target)) {
          continue
        }
        if (rule.id === targetRule.id) {
          return runtimeIndex
        }
        runtimeIndex += 1
      }
      return null
    },
    [quickRulesData, runtimeRuleTargets]
  )

  const handleQuickRuleSaved = useCallback(async () => {
    await mutateQuickRules()
    setTimeout(() => {
      void mutateRules()
    }, 250)
  }, [mutateQuickRules, mutateRules])

  const handleToggleQuickRule = useCallback(
    async (rule: QuickRule) => {
      const nextEnabled = !rule.enabled
      const runtimeIndex = getQuickRuleRuntimeIndex(rule)
      const previousQuickRulesData = quickRulesData
      await mutateQuickRules(
        (current) =>
          current
            ? {
                ...current,
                rules: current.rules.map((item) =>
                  item.id === rule.id ? { ...item, enabled: nextEnabled } : item
                )
              }
            : current,
        { revalidate: false }
      )

      try {
        if (runtimeIndex !== null) {
          await mihomoToggleRuleDisabled({ [runtimeIndex]: !nextEnabled })
        }
        await updateQuickRule(profileId, rule.id, { enabled: nextEnabled })
        await mutateQuickRules()
        setTimeout(() => {
          void mutateRules()
        }, 250)
      } catch (error) {
        if (runtimeIndex !== null) {
          await mihomoToggleRuleDisabled({ [runtimeIndex]: !rule.enabled }).catch(() => undefined)
        }
        await mutateQuickRules(previousQuickRulesData, { revalidate: false })
        notifyError(t('rules.toggleFailed', { error: String(error) }))
      }
    },
    [getQuickRuleRuntimeIndex, quickRulesData, profileId, mutateQuickRules, mutateRules, t]
  )

  const confirmDeleteQuickRule = useCallback(
    async (rule: QuickRule) => {
      try {
        await removeQuickRule(profileId, rule.id)
        await mutateQuickRules()
        setTimeout(() => {
          void mutateRules()
        }, 250)
      } catch (error) {
        notifyError(t('rules.deleteFailed', { error: String(error) }))
      }
    },
    [profileId, mutateQuickRules, mutateRules, t]
  )

  const handleDeleteQuickRule = useCallback((rule: QuickRule) => {
    setPendingDeleteQuickRule(rule)
  }, [])

  return (
    <div className="flex-1 min-h-0 overflow-y-auto">
      {isQuickRuleModalOpen && (
        <QuickRuleEditorModal
          profileId={profileId}
          rule={editingQuickRule}
          onClose={onCloseQuickRuleModal}
          onSaved={handleQuickRuleSaved}
        />
      )}
      {pendingDeleteQuickRule && (
        <ConfirmModal
          title={t('page.rules.delete')}
          confirmText={t('common.delete')}
          cancelText={t('common.cancel')}
          confirmColor="danger"
          onChange={(open) => {
            if (!open) setPendingDeleteQuickRule(null)
          }}
          onConfirm={() => confirmDeleteQuickRule(pendingDeleteQuickRule)}
          description={
            <div className="flex flex-col gap-3">
              <p className="text-sm text-foreground/85">{t('rules.deleteConfirmDescription')}</p>
              <code className="rounded-2xl border border-danger/20 bg-danger/10 px-3 py-2 font-mono text-sm text-danger">
                {formatQuickRule(pendingDeleteQuickRule)}
              </code>
            </div>
          }
        />
      )}

      <div className="w-full min-h-full flex flex-col px-2 pb-6">
        {quickRulesData?.enabled === false && (
          <div className="mx-2 mb-3 flex items-center gap-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-warning-700 dark:text-warning-300">
            <Chip
              size="sm"
              variant="flat"
              color="warning"
              classNames={{ content: 'text-[10px] font-medium' }}
            >
              {t('rules.disabledBadge')}
            </Chip>
            <span>{t('rules.disabledDescription')}</span>
          </div>
        )}
        {filteredQuickRules.length > 0 ? (
          <div className="flex flex-col">
            {filteredQuickRules.map((rule, index) => {
              const targetMissing = missingRuleTargetIds.has(rule.id)
              const effectiveTarget =
                targetMissing && runtimeRuleTargets.has('Proxy') ? 'Proxy' : rule.target
              const finalNode = resolveFinalProxyNode(groups, effectiveTarget) ?? undefined
              return (
                <LocalRuleItem
                  key={rule.id}
                  rule={rule}
                  effectiveTarget={effectiveTarget}
                  index={index}
                  targetMissing={targetMissing}
                  finalNode={finalNode}
                  onToggle={handleToggleQuickRule}
                  onEdit={onOpenEditQuickRule}
                  onDelete={handleDeleteQuickRule}
                />
              )
            })}
          </div>
        ) : (
          <div className="flex-1 min-h-0">
            <EmptyState
              icon={<List />}
              title={deferredFilter ? t('rules.noMatchedLocal') : t('rules.emptyLocal')}
            />
          </div>
        )}
      </div>
    </div>
  )
}

export default LocalRulesTab
