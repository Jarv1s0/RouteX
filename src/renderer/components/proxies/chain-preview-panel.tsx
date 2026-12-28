import React, { useCallback, useMemo } from 'react'
import { ArrowRight, Globe, Server, User } from 'lucide-react'
import { useGroups } from '@renderer/hooks/use-groups'
import { useI18n } from '@renderer/i18n'

interface Props {
  chain: ChainItem
}

const STYLE_VARIANTS = {
  dialer: {
    iconBox: 'bg-violet-500/12 text-violet-600 dark:text-violet-400 border-violet-500/20',
    roleText: 'text-violet-600/85 dark:text-violet-400/90',
    pill: 'bg-violet-500/8 text-violet-700 dark:text-violet-300 border-violet-500/15'
  },
  target: {
    iconBox: 'bg-orange-500/12 text-orange-600 dark:text-orange-400 border-orange-500/20',
    roleText: 'text-orange-600/85 dark:text-orange-400/90',
    pill: 'bg-orange-500/8 text-orange-700 dark:text-orange-300 border-orange-500/15'
  }
} as const

interface NodeCardProps {
  title: string
  name: string
  variant: keyof typeof STYLE_VARIANTS
  index: number
  groupTypeLabels: Partial<Record<string, string>>
  nodeCountLabel: (count: number) => string
  groupInfo?: {
    isGroup: boolean
    activeNode?: string
    nodeCount?: number
    groupType?: string
  }
}

const PreviewNodeCard = React.memo(function PreviewNodeCard({
  title,
  name,
  variant,
  index,
  groupTypeLabels,
  nodeCountLabel,
  groupInfo
}: NodeCardProps) {
  const styles = STYLE_VARIANTS[variant]
  const displayName = groupInfo?.activeNode || name
  const typeLabel =
    groupInfo?.isGroup && groupInfo.groupType
      ? groupTypeLabels[groupInfo.groupType] || groupInfo.groupType
      : null

  const metaParts: string[] = []
  if (typeLabel) metaParts.push(typeLabel)
  if (groupInfo?.isGroup && groupInfo.nodeCount !== undefined) {
    metaParts.push(nodeCountLabel(groupInfo.nodeCount))
  }

  return (
    <div
      style={{ animationDelay: `${index * 60}ms` }}
      className="animate-fade-in-up flex min-h-[104px] min-w-0 flex-1 flex-col items-start justify-between rounded-2xl border px-3.5 py-3 text-left transition-[border-color,box-shadow] duration-150 select-none bg-white/88 border-black/[0.07] shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_2px_10px_rgba(15,23,42,0.04)] hover:border-black/[0.12] hover:shadow-[0_6px_18px_rgba(15,23,42,0.06)] dark:bg-[#191D25]/92 dark:border-white/[0.075] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_4px_14px_rgba(0,0,0,0.3)] dark:hover:border-white/[0.14]"
    >
      <div className="flex w-full min-w-0 flex-col gap-2">
        <div className="flex items-center gap-1.5">
          <div
            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border ${styles.iconBox}`}
          >
            <Server className="h-3.5 w-3.5" strokeWidth={1.9} />
          </div>
          <span className={`truncate text-[11px] font-semibold leading-tight ${styles.roleText}`}>
            {title}
          </span>
        </div>

        <div
          className="line-clamp-2 break-words pt-[1px] text-[13px] font-semibold leading-[1.45] text-foreground [overflow-wrap:anywhere]"
          title={displayName}
        >
          {displayName}
        </div>
      </div>

      {metaParts.length > 0 && (
        <div className="mt-2.5 w-full">
          <div
            className={`inline-flex max-w-full items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${styles.pill}`}
          >
            <span className="truncate">{metaParts.join(' · ')}</span>
          </div>
        </div>
      )}
    </div>
  )
})

PreviewNodeCard.displayName = 'PreviewNodeCard'

/**
 * 代理链管理弹窗内的内联链路预览面板，避免额外叠加第三层弹窗。
 */
const ChainPreviewPanel: React.FC<Props> = ({ chain }) => {
  const { t } = useI18n()
  const { groups } = useGroups()

  const findGroupByName = useCallback(
    (searchName: string): ControllerMixedGroup | ControllerGroupDetail | undefined => {
      if (!groups || !searchName) return undefined

      const topLevel = groups.find((g) => g.name === searchName)
      if (topLevel) return topLevel

      for (const group of groups) {
        if (group.all) {
          for (const item of group.all) {
            if ('all' in item && item.name === searchName) {
              return item as ControllerGroupDetail
            }
          }
        }
      }

      return undefined
    },
    [groups]
  )

  const getGroupInfo = useCallback(
    (name: string) => {
      const group = findGroupByName(name)
      if (!group) return undefined
      return {
        isGroup: true,
        activeNode: group.now,
        nodeCount: 'all' in group ? (group as ControllerMixedGroup).all?.length : undefined,
        groupType: group.type
      }
    },
    [findGroupByName]
  )

  const groupTypeLabels = useMemo<Partial<Record<string, string>>>(
    () => ({
      URLTest: t('proxyChains.type.urlTest'),
      Selector: t('proxyChains.type.selector'),
      Fallback: t('proxyChains.type.fallback'),
      LoadBalance: t('proxyChains.type.loadBalance')
    }),
    [t]
  )

  const nodeCountLabel = useCallback((count: number) => t('proxyChains.nodeCount', { count }), [t])

  const appliedGroups = chain.targetGroups ?? []

  return (
    <div className="rounded-2xl border border-black/[0.06] bg-default-100/45 px-4 py-4 dark:border-white/[0.065] dark:bg-[#12151C]/90">
      <div className="mb-3.5 flex flex-wrap items-center justify-center gap-1.5 text-[11px] font-medium text-foreground/50 select-none">
        <span className="inline-flex items-center gap-1 text-blue-600/80 dark:text-blue-400/85">
          <User className="h-3 w-3" strokeWidth={2} />
          {t('proxyChains.localMachine')}
        </span>
        <ArrowRight className="h-2.5 w-2.5 shrink-0 opacity-45" strokeWidth={2.2} />
        <span className="text-violet-600/85 dark:text-violet-400/90">
          {t('proxyChains.dialerNode')}
        </span>
        <ArrowRight className="h-2.5 w-2.5 shrink-0 opacity-45" strokeWidth={2.2} />
        <span className="text-orange-600/85 dark:text-orange-400/90">
          {t('proxyChains.targetNode')}
        </span>
        <ArrowRight className="h-2.5 w-2.5 shrink-0 opacity-45" strokeWidth={2.2} />
        <span className="inline-flex items-center gap-1 text-emerald-600/80 dark:text-emerald-400/85">
          <Globe className="h-3 w-3" strokeWidth={2} />
          {t('proxyChains.internet')}
        </span>
      </div>

      <div className="flex items-stretch">
        <PreviewNodeCard
          title={t('proxyChains.dialerNode')}
          name={chain.dialerProxy}
          variant="dialer"
          index={0}
          groupTypeLabels={groupTypeLabels}
          nodeCountLabel={nodeCountLabel}
          groupInfo={getGroupInfo(chain.dialerProxy)}
        />

        <div
          style={{ animationDelay: '100ms' }}
          className="animate-scale-x-up relative flex w-14 shrink-0 items-center justify-center select-none"
          aria-hidden="true"
        >
          <div className="relative h-[2px] w-full overflow-hidden rounded-full bg-black/[0.09] dark:bg-white/[0.12]">
            <div
              className="animate-loop-translate-x absolute inset-y-0 w-1/2 rounded-full"
              style={{
                background:
                  'linear-gradient(90deg, transparent, rgba(139, 92, 246, 0.55), rgba(249, 115, 22, 0.55), transparent)'
              }}
            />
          </div>
          <div className="absolute flex h-[22px] w-[22px] items-center justify-center rounded-full border border-black/[0.08] bg-white text-foreground/55 shadow-sm dark:border-white/[0.1] dark:bg-[#1E232D] dark:text-foreground/65">
            <ArrowRight className="h-3 w-3" strokeWidth={2.2} />
          </div>
        </div>

        <PreviewNodeCard
          title={t('proxyChains.targetNode')}
          name={chain.targetProxy}
          variant="target"
          index={1}
          groupTypeLabels={groupTypeLabels}
          nodeCountLabel={nodeCountLabel}
          groupInfo={getGroupInfo(chain.targetProxy)}
        />
      </div>

      {appliedGroups.length > 0 && (
        <div className="mt-3.5 flex justify-center">
          <div
            className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-emerald-500/15 bg-emerald-500/8 px-2.5 py-0.5 text-[11px] text-emerald-700 dark:text-emerald-300"
            title={`${t('proxyChains.appliedGroups')}: ${appliedGroups.join('、')}`}
          >
            <span className="shrink-0 opacity-75">{t('proxyChains.appliedGroups')}</span>
            <span className="truncate font-medium">{appliedGroups.join(' · ')}</span>
          </div>
        </div>
      )}
    </div>
  )
}

export default ChainPreviewPanel
