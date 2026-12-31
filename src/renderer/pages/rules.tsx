import React from 'react'
import { Button, Tab, Tabs } from '@heroui/react'
import { Check, Copy, Plus, Power, PowerOff, RefreshCw } from 'lucide-react'
import BasePage from '@renderer/components/base/base-page'
import ToolbarFilterInput from '@renderer/components/base/toolbar-filter-input'
import LocalRulesTab from '@renderer/components/rules/local-rules-tab'
import RemoteRulesTab from '@renderer/components/rules/remote-rules-tab'
import GeoData from '@renderer/components/resources/geo-data'
import { useRulesPageModel } from '@renderer/hooks/use-rules-page-model'
import { CARD_STYLES } from '@renderer/utils/card-styles'
import { useI18n } from '@renderer/i18n'

const RulesPage: React.FC = () => {
  const { t } = useI18n()
  const {
    filter,
    setFilter,
    deferredFilter,
    activeTab,
    setActiveTab,
    updating,
    updatingAll,
    editingQuickRule,
    isQuickRuleModalOpen,
    batchTogglingQuickRules,
    groups,
    yamlCopied,
    quickRulesProfileId,
    quickRulesData,
    mutateQuickRules,
    mutateRules,
    runtimeRuleTargets,
    missingRuleTargetIds,
    filteredQuickRules,
    allQuickRules,
    hasEnabledQuickRules,
    baseRemoteItems,
    remoteItems,
    isRemoteItemDisabled,
    toggleRule,
    onUpdate,
    updateAll,
    openCreateQuickRule,
    openEditQuickRule,
    closeQuickRuleModal,
    handleCopyQuickRulesYaml,
    handleToggleAllQuickRules
  } = useRulesPageModel()

  return (
    <BasePage title={t('page.rules.title')} contentClassName="flex flex-col overflow-hidden">
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
        <div className="shrink-0 z-40 bg-transparent w-full overflow-x-auto pb-2 px-2 pt-2">
          <div className={`w-full flex items-center gap-2 ${CARD_STYLES.GLASS_TOOLBAR}`}>
            <Tabs
              size="md"
              variant="solid"
              radius="lg"
              selectedKey={activeTab}
              onSelectionChange={(key) => setActiveTab(key as string)}
              classNames={CARD_STYLES.GLASS_TABS}
            >
              <Tab key="local" title={t('page.rules.local')} />
              <Tab key="remote" title={t('page.rules.remote')} />
              <Tab key="geodata" title="GeoData" />
            </Tabs>
            {['local', 'remote'].includes(activeTab) && (
              <ToolbarFilterInput
                value={filter}
                onValueChange={setFilter}
                placeholder={t('common.filter')}
                countLabel={
                  activeTab === 'local'
                    ? `${filteredQuickRules.length} / ${quickRulesData?.rules.length ?? 0}`
                    : `${remoteItems.length} / ${baseRemoteItems.length}`
                }
              />
            )}
            {activeTab === 'local' && (
              <div className="ml-auto flex shrink-0 items-center gap-1">
                {allQuickRules.length > 0 && (
                  <>
                    <Button
                      size="sm"
                      isIconOnly
                      variant="light"
                      aria-label={t('page.rules.copyYaml')}
                      title={t('page.rules.copyYaml')}
                      className={CARD_STYLES.TOOLBAR_ICON_BUTTON}
                      onPress={() => void handleCopyQuickRulesYaml()}
                    >
                      {yamlCopied ? (
                        <Check className="text-[14px] text-success" />
                      ) : (
                        <Copy className="text-[14px]" />
                      )}
                    </Button>
                    <Button
                      size="sm"
                      isIconOnly
                      variant="light"
                      isLoading={batchTogglingQuickRules}
                      aria-label={
                        hasEnabledQuickRules ? t('page.rules.disableAll') : t('page.rules.enableAll')
                      }
                      title={
                        hasEnabledQuickRules ? t('page.rules.disableAll') : t('page.rules.enableAll')
                      }
                      className={CARD_STYLES.TOOLBAR_ICON_BUTTON}
                      onPress={() => void handleToggleAllQuickRules()}
                    >
                      {hasEnabledQuickRules ? (
                        <PowerOff className="text-[14px]" />
                      ) : (
                        <Power className="text-[14px]" />
                      )}
                    </Button>
                  </>
                )}
                <Button
                  size="sm"
                  variant="flat"
                  className={`shrink-0 gap-1.5 px-3 ${CARD_STYLES.TOOLBAR_PRIMARY_ACCENT}`}
                  startContent={<Plus className="text-[14px]" />}
                  onPress={openCreateQuickRule}
                >
                  {t('page.rules.create')}
                </Button>
              </div>
            )}
            {activeTab === 'remote' && (
              <Button
                size="sm"
                variant="flat"
                isLoading={updatingAll}
                className={`shrink-0 gap-1.5 px-3 ${CARD_STYLES.TOOLBAR_PRIMARY_ACCENT}`}
                startContent={<RefreshCw className="text-[14px]" />}
                onPress={() => void updateAll()}
              >
                {t('common.updateAll')}
              </Button>
            )}
          </div>
        </div>
        {activeTab === 'local' && (
          <LocalRulesTab
            profileId={quickRulesProfileId}
            quickRulesData={quickRulesData}
            filteredQuickRules={filteredQuickRules}
            missingRuleTargetIds={missingRuleTargetIds}
            runtimeRuleTargets={runtimeRuleTargets}
            groups={groups}
            deferredFilter={deferredFilter}
            isQuickRuleModalOpen={isQuickRuleModalOpen}
            editingQuickRule={editingQuickRule}
            onOpenCreateQuickRule={openCreateQuickRule}
            onOpenEditQuickRule={openEditQuickRule}
            onCloseQuickRuleModal={closeQuickRuleModal}
            mutateQuickRules={mutateQuickRules}
            mutateRules={mutateRules}
          />
        )}
        {activeTab === 'remote' && (
          <RemoteRulesTab
            remoteItems={remoteItems}
            deferredFilter={deferredFilter}
            updating={updating}
            isRemoteItemDisabled={isRemoteItemDisabled}
            onToggleRule={toggleRule}
            onUpdateProvider={onUpdate}
          />
        )}
        {activeTab === 'geodata' && (
          <div className="flex-1 min-h-0 overflow-y-auto">
            <div className="w-full px-2 pb-6">
              <GeoData />
            </div>
          </div>
        )}
      </div>
    </BasePage>
  )
}

export default RulesPage
