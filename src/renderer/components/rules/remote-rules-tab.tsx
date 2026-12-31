import React, { useEffect, useState } from 'react'
import { Virtuoso } from 'react-virtuoso'
import { Box } from 'lucide-react'
import EmptyState from '@renderer/components/base/empty-state'
import RemoteRuleItem from '@renderer/components/rules/remote-rule-item'
import Viewer from '@renderer/components/resources/viewer'
import { getRuntimeConfig } from '@renderer/api/mihomo'
import { getHash } from '@renderer/utils/hash'
import { useI18n } from '@renderer/i18n'

type RuleProviderConfigWithMerge = RuleProviderConfig & {
  '<<'?: RuleProviderConfig | RuleProviderConfig[]
}

const mergeRuleProviderConfig = (
  provider: RuleProviderConfigWithMerge | undefined
): RuleProviderConfig | undefined => {
  if (!provider) return undefined

  const mergeValue = provider['<<']
  const mergedFrom =
    Array.isArray(mergeValue) ? Object.assign({}, ...mergeValue) : mergeValue || {}

  const ownFields = { ...provider }
  delete ownFields['<<']
  return {
    ...mergedFrom,
    ...ownFields
  }
}

export interface RemoteRuleListItem {
  rule?: ControllerRulesDetail
  provider?: ControllerRuleProviderDetail
  originalIndex?: number
}

interface RemoteRulesTabProps {
  remoteItems: RemoteRuleListItem[]
  deferredFilter: string
  updating: Record<string, boolean>
  isRemoteItemDisabled: (item: RemoteRuleListItem) => boolean
  onToggleRule: (index: number) => void
  onUpdateProvider: (name: string) => void
}

const RemoteRulesTab: React.FC<RemoteRulesTabProps> = ({
  remoteItems,
  deferredFilter,
  updating,
  isRemoteItemDisabled,
  onToggleRule,
  onUpdateProvider
}) => {
  const { t } = useI18n()
  const [showDetails, setShowDetails] = useState({
    show: false,
    path: '',
    type: '',
    title: '',
    format: '',
    providerType: '',
    behavior: ''
  })

  useEffect(() => {
    if (showDetails.title) {
      const fetchProviderPath = async (name: string): Promise<void> => {
        try {
          const config = await getRuntimeConfig()
          const provider = mergeRuleProviderConfig(
            config?.['rule-providers']?.[name] as RuleProviderConfigWithMerge | undefined
          )
          if (provider) {
            setShowDetails((prev) => ({
              ...prev,
              show: true,
              path: provider?.path || `rules/${getHash(provider?.url || '')}`,
              behavior: provider?.behavior || 'domain'
            }))
          }
        } catch {
          setShowDetails((prev) => ({ ...prev, path: '' }))
        }
      }
      fetchProviderPath(showDetails.title)
    }
  }, [showDetails.title])

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      {showDetails.show && (
        <Viewer
          path={showDetails.path}
          type={showDetails.type}
          title={showDetails.title}
          format={showDetails.format}
          providerType={showDetails.providerType}
          behavior={showDetails.behavior}
          onClose={() =>
            setShowDetails({
              show: false,
              path: '',
              type: '',
              title: '',
              format: '',
              providerType: '',
              behavior: ''
            })
          }
        />
      )}
      {remoteItems.length === 0 ? (
        <EmptyState
          icon={<Box />}
          title={deferredFilter ? t('rules.noMatchedRemote') : t('common.noData')}
        />
      ) : (
        <Virtuoso
          data={remoteItems}
          itemContent={(i, item) => {
            const isDisabled = isRemoteItemDisabled(item)

            return (
              <RemoteRuleItem
                rule={item.rule}
                provider={item.provider}
                index={i}
                enabled={!isDisabled}
                updating={item.provider ? updating[item.provider.name] || false : false}
                onToggle={
                  item.originalIndex !== undefined
                    ? () => onToggleRule(item.originalIndex!)
                    : undefined
                }
                onUpdate={item.provider ? () => onUpdateProvider(item.provider!.name) : undefined}
                onView={
                  item.provider
                    ? () => {
                        setShowDetails({
                          show: false,
                          providerType: 'rule-providers',
                          path: item.provider!.name,
                          type: item.provider!.vehicleType,
                          title: item.provider!.name,
                          format: item.provider!.format,
                          behavior: item.provider!.behavior
                        })
                      }
                    : undefined
                }
              />
            )
          }}
        />
      )}
    </div>
  )
}

export default RemoteRulesTab
