import { Dropdown, DropdownItem, DropdownMenu, DropdownTrigger, ModalBody } from '@heroui/react'
import React, { useState, useMemo, useRef, useLayoutEffect, useCallback } from 'react'
import { ArrowRight, ChevronDown, Globe, Link, Plug, Server, User } from 'lucide-react'
import { useGroups } from '@renderer/hooks/use-groups'
import BaseModal, { BaseModalHeader } from '@renderer/components/base/base-modal'
import EmptyState from '@renderer/components/base/empty-state'
import { useI18n } from '@renderer/i18n'
import { CARD_STYLES } from '@renderer/utils/card-styles'

interface Props {
  chains: ChainItem[]
  initialChainId?: string
  onClose: () => void
}

const STYLE_VARIANTS = {
  user: {
    iconBox: 'bg-blue-500/12 text-blue-600 dark:text-blue-400 border-blue-500/20',
    roleText: 'text-blue-600/80 dark:text-blue-400/85',
    pill: 'bg-blue-500/8 text-blue-700 dark:text-blue-300 border-blue-500/15',
    lineGlow: 'rgba(59, 130, 246, 0.55)'
  },
  dialer: {
    iconBox: 'bg-violet-500/12 text-violet-600 dark:text-violet-400 border-violet-500/20',
    roleText: 'text-violet-600/80 dark:text-violet-400/85',
    pill: 'bg-violet-500/8 text-violet-700 dark:text-violet-300 border-violet-500/15',
    lineGlow: 'rgba(139, 92, 246, 0.55)'
  },
  target: {
    iconBox: 'bg-orange-500/12 text-orange-600 dark:text-orange-400 border-orange-500/20',
    roleText: 'text-orange-600/80 dark:text-orange-400/85',
    pill: 'bg-orange-500/8 text-orange-700 dark:text-orange-300 border-orange-500/15',
    lineGlow: 'rgba(249, 115, 22, 0.55)'
  },
  internet: {
    iconBox: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 border-emerald-500/20',
    roleText: 'text-emerald-600/80 dark:text-emerald-400/85',
    pill: 'bg-emerald-500/8 text-emerald-700 dark:text-emerald-300 border-emerald-500/15',
    lineGlow: 'rgba(16, 185, 129, 0.55)'
  }
} as const

type VariantKey = keyof typeof STYLE_VARIANTS

interface NodeCardProps {
  icon: React.ElementType
  title: string
  name?: string
  variant: VariantKey
  isEndpoint?: boolean
  index?: number
  targetGroups?: string[]
  groupTypeLabels: Partial<Record<string, string>>
  appliedGroupsLabel: string
  nodeCountLabel: (count: number) => string
  groupInfo?: {
    isGroup: boolean
    activeNode?: string
    nodeCount?: number
    groupType?: string
  }
}

const NodeCard = React.memo(function NodeCard({
  icon: Icon,
  title,
  name,
  variant,
  isEndpoint = false,
  index = 0,
  targetGroups,
  groupTypeLabels,
  appliedGroupsLabel,
  nodeCountLabel,
  groupInfo
}: NodeCardProps) {
  const styles = STYLE_VARIANTS[variant]
  const displayName = groupInfo?.activeNode || name || title
  const typeLabel =
    groupInfo?.isGroup && groupInfo.groupType
      ? groupTypeLabels[groupInfo.groupType] || groupInfo.groupType
      : null

  const metaParts: string[] = []
  if (typeLabel) metaParts.push(typeLabel)
  if (groupInfo?.isGroup && groupInfo.nodeCount !== undefined) {
    metaParts.push(nodeCountLabel(groupInfo.nodeCount))
  }

  const hasFooter = Boolean((targetGroups && targetGroups.length > 0) || metaParts.length > 0)

  return (
    <div
      style={{ animationDelay: `${index * 70}ms` }}
      className={`animate-fade-in-up relative flex flex-col rounded-2xl border backdrop-blur-md transition-all duration-200 select-none ${
        isEndpoint
          ? 'w-[132px] min-h-[132px] px-3.5 py-4 items-center text-center'
          : 'w-[208px] min-h-[132px] p-3.5 items-start text-left'
      } ${
        hasFooter ? 'justify-between' : 'justify-center'
      } bg-white/85 border-black/[0.07] shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_2px_10px_rgba(15,23,42,0.04)] hover:border-black/[0.13] hover:shadow-[0_6px_20px_rgba(15,23,42,0.07)] dark:bg-[#191D25]/92 dark:border-white/[0.075] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_4px_16px_rgba(0,0,0,0.32)] dark:hover:border-white/[0.14]`}
    >
      <div className={`flex items-center gap-2.5 w-full ${isEndpoint ? 'flex-col gap-2' : ''}`}>
        <div
          className={`flex shrink-0 items-center justify-center rounded-xl border ${
            isEndpoint ? 'w-9 h-9' : 'w-8 h-8'
          } ${styles.iconBox}`}
        >
          <Icon className="w-[17px] h-[17px]" strokeWidth={1.9} />
        </div>
        <div className={`min-w-0 flex-1 ${isEndpoint ? 'text-center' : ''}`}>
          <div className={`text-[11px] font-semibold tracking-wide ${styles.roleText}`}>
            {title}
          </div>
          <div
            className={`mt-0.5 font-semibold text-foreground leading-snug ${
              isEndpoint
                ? 'text-[13px] truncate max-w-[104px]'
                : 'text-[13px] line-clamp-2 break-words [overflow-wrap:anywhere]'
            }`}
            title={displayName}
          >
            {displayName}
          </div>
        </div>
      </div>

      {hasFooter && (
        <div className={`mt-2.5 w-full ${isEndpoint ? 'flex justify-center' : ''}`}>
          {targetGroups && targetGroups.length > 0 ? (
            <div
              className={`inline-flex max-w-full items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] ${styles.pill}`}
              title={`${appliedGroupsLabel}: ${targetGroups.join(', ')}`}
            >
              <span className="opacity-70 shrink-0">{appliedGroupsLabel}</span>
              <span className="font-medium truncate">{targetGroups.join(', ')}</span>
            </div>
          ) : (
            <div
              className={`inline-flex max-w-full items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${styles.pill}`}
            >
              <span className="truncate">{metaParts.join(' · ')}</span>
            </div>
          )}
        </div>
      )}
    </div>
  )
})

NodeCard.displayName = 'NodeCard'

const ConnectionLine = React.memo(function ConnectionLine({
  variant,
  delay,
  index = 0
}: {
  variant: VariantKey
  delay: number
  index?: number
}) {
  const glowColor = STYLE_VARIANTS[variant].lineGlow

  return (
    <div
      style={{ animationDelay: `${index * 90 + 120}ms` }}
      className="animate-scale-x-up flex items-center gap-1 px-1.5 shrink-0 select-none"
      aria-hidden="true"
    >
      <div className="relative w-8 h-[2px] rounded-full bg-black/[0.09] dark:bg-white/[0.12] overflow-hidden">
        <div
          className="animate-loop-translate-x absolute inset-y-0 w-1/2 rounded-full"
          style={{
            background: `linear-gradient(90deg, transparent, ${glowColor}, transparent)`,
            animationDelay: `${delay}s`
          }}
        />
      </div>
      <div className="flex h-[18px] w-[18px] items-center justify-center rounded-full border border-black/[0.08] bg-white/80 text-foreground/45 dark:border-white/[0.09] dark:bg-[#1E232D] dark:text-foreground/55">
        <ArrowRight className="w-2.5 h-2.5" strokeWidth={2.2} />
      </div>
    </div>
  )
})

ConnectionLine.displayName = 'ConnectionLine'

const ScaleWrapper = React.memo(function ScaleWrapper({ children }: { children: React.ReactNode }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(1)
  const scaleRef = useRef(scale)

  useLayoutEffect(() => {
    const updateScale = () => {
      if (containerRef.current && contentRef.current) {
        const containerWidth = containerRef.current.clientWidth
        const contentWidth = contentRef.current.scrollWidth
        const newScale = containerWidth < contentWidth ? (containerWidth - 16) / contentWidth : 1
        const clampedScale = Math.max(0.5, Math.min(1, newScale))
        if (Math.abs(clampedScale - scaleRef.current) > 0.01) {
          scaleRef.current = clampedScale
          setScale(clampedScale)
        }
      }
    }

    updateScale()

    const observer = new ResizeObserver(() => updateScale())
    if (containerRef.current) observer.observe(containerRef.current)
    return () => observer.disconnect()
  }, [])

  return (
    <div
      ref={containerRef}
      className="w-full flex items-center justify-center overflow-visible py-2"
    >
      <div
        ref={contentRef}
        style={{ transform: `scale(${scale})` }}
        className="origin-center transition-transform duration-200 ease-out"
      >
        {children}
      </div>
    </div>
  )
})

ScaleWrapper.displayName = 'ScaleWrapper'

const ChainPreviewModal: React.FC<Props> = ({ chains, initialChainId, onClose }) => {
  const { t } = useI18n()
  const { groups } = useGroups()
  const [selectedChainId, setSelectedChainId] = useState<string>(() => {
    if (initialChainId && chains.some((c) => c.id === initialChainId)) {
      return initialChainId
    }
    return chains.length > 0 ? chains[0].id : ''
  })

  const selectedChain = useMemo(
    () => chains.find((c) => c.id === selectedChainId) ?? chains[0],
    [chains, selectedChainId]
  )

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
    (name?: string) => {
      if (!name) return undefined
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

  const nodeCardLabels = {
    appliedGroupsLabel: t('proxyChains.appliedGroups'),
    nodeCountLabel: (count: number) => t('proxyChains.nodeCount', { count }),
    groupTypeLabels
  }

  return (
    <BaseModal size="5xl" maxWidthPx={920} scrollBehavior="normal" onClose={onClose}>
      <BaseModalHeader
        onClose={onClose}
        title={
          <div className="flex items-center gap-2">
            <Link className="w-[18px] h-[18px] text-primary" />
            <span className="font-bold">{t('proxyChains.preview')}</span>
            <span className="text-xs font-medium text-foreground/65 bg-default-100 dark:bg-white/[0.06] px-2 py-0.5 rounded-full">
              {t('proxyChains.totalNodes', { count: chains.length })}
            </span>
          </div>
        }
        actions={
          selectedChain ? (
            <div className="flex items-center gap-2 mr-1 select-none">
              <span className="text-xs font-medium text-foreground/55 whitespace-nowrap">
                {t('proxyChains.selectChain')}
              </span>
              <Dropdown
                classNames={{
                  ...CARD_STYLES.GLASS_DROPDOWN,
                  content: `${CARD_STYLES.GLASS_DROPDOWN.content} !min-w-[120px] p-1`
                }}
                placement="bottom-end"
              >
                <DropdownTrigger>
                  <button
                    type="button"
                    aria-label={t('proxyChains.selectChain')}
                    className={`${CARD_STYLES.TOPBAR_CAPSULE} !h-7 gap-1.5 pl-2.5 pr-2 max-w-[200px] cursor-pointer select-none active:scale-[0.98] motion-reduce:transform-none`}
                  >
                    <span className="text-xs font-medium text-foreground truncate">
                      {selectedChain.name}
                    </span>
                    <ChevronDown
                      className="w-3.5 h-3.5 shrink-0 text-foreground/45"
                      strokeWidth={2}
                    />
                  </button>
                </DropdownTrigger>
                <DropdownMenu
                  aria-label={t('proxyChains.selectChain')}
                  className="min-w-0 p-0"
                  itemClasses={{
                    base: 'rounded-xl px-2.5 py-1.5 text-xs'
                  }}
                  selectionMode="single"
                  disallowEmptySelection
                  selectedKeys={new Set([selectedChain.id])}
                  onAction={(key) => {
                    setSelectedChainId(String(key))
                  }}
                >
                  {chains.map((chain) => (
                    <DropdownItem key={chain.id} textValue={chain.name}>
                      {chain.name}
                    </DropdownItem>
                  ))}
                </DropdownMenu>
              </Dropdown>
            </div>
          ) : undefined
        }
      />
      <ModalBody className="px-6 pt-1 pb-6 min-h-[220px] flex flex-col">
        {chains.length === 0 ? (
          <div className="flex-1 flex items-center justify-center py-8">
            <EmptyState icon={<Plug />} title={t('proxyChains.emptyTitle')} />
          </div>
        ) : (
          selectedChain && (
            <div className="flex-1 rounded-2xl px-4 py-7 flex items-center justify-center overflow-x-auto bg-default-100/45 dark:bg-[#12151C]/90 border border-black/[0.06] dark:border-white/[0.065]">
              <ScaleWrapper>
                <div className="flex items-stretch justify-center min-w-max">
                  <NodeCard
                    icon={User}
                    title={t('proxyChains.user')}
                    name={t('proxyChains.localMachine')}
                    variant="user"
                    isEndpoint
                    index={0}
                    {...nodeCardLabels}
                  />

                  <ConnectionLine variant="dialer" delay={0} index={0} />

                  <NodeCard
                    icon={Server}
                    title={t('proxyChains.dialerNode')}
                    name={selectedChain.dialerProxy}
                    variant="dialer"
                    index={1}
                    groupInfo={getGroupInfo(selectedChain.dialerProxy)}
                    {...nodeCardLabels}
                  />

                  <ConnectionLine variant="target" delay={0.35} index={1} />

                  <NodeCard
                    icon={Server}
                    title={t('proxyChains.targetNode')}
                    name={selectedChain.targetProxy}
                    variant="target"
                    index={2}
                    groupInfo={getGroupInfo(selectedChain.targetProxy)}
                    {...nodeCardLabels}
                  />

                  <ConnectionLine variant="internet" delay={0.7} index={2} />

                  <NodeCard
                    icon={Globe}
                    title={t('proxyChains.internet')}
                    name={t('proxyChains.destinationSite')}
                    variant="internet"
                    isEndpoint
                    index={3}
                    targetGroups={selectedChain.targetGroups}
                    {...nodeCardLabels}
                  />
                </div>
              </ScaleWrapper>
            </div>
          )
        )}
      </ModalBody>
    </BaseModal>
  )
}

export default ChainPreviewModal
