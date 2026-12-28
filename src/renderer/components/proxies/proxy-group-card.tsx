import { Button, Card, CardBody } from '@heroui/react'
import { Gauge } from 'lucide-react'
import { useAppStore } from '@renderer/store/use-app-store'
import { useShallow } from 'zustand/react/shallow'
import { memo } from 'react'
import { normalizeNodeName } from '@renderer/utils/flags'
import CountryFlag from '@renderer/components/base/country-flag'
import { useResolvedImageSrc } from '@renderer/components/base/remote-image'
import { useI18n } from '@renderer/i18n'
import { getDelayColorClass } from '@renderer/utils/delay-color'
import { CARD_STYLES } from '@renderer/utils/card-styles'
import { useSortableCard } from '@renderer/hooks/use-sortable-card'
import { DEFAULT_DELAY_THRESHOLDS } from '@shared/defaults/app'

type ProxyListItem = ControllerProxiesDetail | ControllerGroupDetail

function isProxyListItem(value: unknown): value is ProxyListItem {
  return Boolean(value && typeof value === 'object' && 'name' in value)
}

function getCurrentProxyIcon(group: ControllerMixedGroup): string {
  const currentProxy = (group.all || []).find(
    (proxy): proxy is ProxyListItem => isProxyListItem(proxy) && proxy.name === group.now
  )

  return currentProxy?.icon?.trim() || ''
}

function isAutoGroupType(type: string): boolean {
  const normalized = type.trim().toLowerCase().replace(/[^a-z]/g, '')
  return ['urltest', 'fallback', 'loadbalance', 'smart'].includes(normalized)
}

export function getGroupStatusDotClass(liveCount: number, totalCount: number): string {
  if (totalCount === 0) return 'bg-default-300'
  return liveCount > 0 ? 'bg-success' : 'bg-danger'
}

export const GroupIconBadge: React.FC<{
  icon?: string
  fallbackFlag?: string
  active?: boolean
  size?: 'md' | 'lg'
}> = ({ icon, fallbackFlag, active = false, size = 'lg' }) => {
  const resolvedIcon = useResolvedImageSrc(icon, { resolveRemote: true })
  const sizeClass = size === 'lg' ? 'w-7 h-7' : 'w-6 h-6'

  if (resolvedIcon.src && !resolvedIcon.failed) {
    return (
      <img
        className={`${sizeClass} shrink-0 object-contain drop-shadow-sm dark:drop-shadow-[0_0_1px_rgba(255,255,255,0.22)] transition-transform duration-150 ease-out group-hover:scale-[1.06] motion-reduce:transition-none`}
        src={resolvedIcon.src}
        alt=""
        onError={resolvedIcon.onError}
      />
    )
  }

  if (fallbackFlag) {
    return (
      <div
        className={`${sizeClass} flex items-center justify-center shrink-0 transition-transform duration-150 ease-out group-hover:scale-[1.06] motion-reduce:transition-none`}
      >
        <CountryFlag flag={fallbackFlag} size={size === 'lg' ? 'lg' : 'md'} />
      </div>
    )
  }

  return (
    <div
      className={`${sizeClass} rounded-xl bg-primary/8 dark:bg-primary/15 flex items-center justify-center shrink-0 transition-transform duration-150 ease-out group-hover:scale-[1.06] motion-reduce:transition-none`}
    >
      <div
        className={`w-2 h-2 rounded-full transition-colors ${active ? 'bg-primary' : 'bg-default-400'}`}
      />
    </div>
  )
}

interface Props {
  group: ControllerMixedGroup
  active: boolean
  onOpen: () => void
  delaying: boolean
  currentDelay: number
  liveCount: number
  onGroupDelay: () => Promise<void>
}

interface CardViewProps extends Props {
  isOverlay?: boolean
  suppressPress?: boolean
  sortableRef?: (node: HTMLElement | null) => void
  sortableAttributes?: React.HTMLAttributes<HTMLElement>
  sortableListeners?: Record<string, unknown>
}

const ProxyGroupCardView: React.FC<CardViewProps> = ({
  group,
  active,
  onOpen,
  delaying,
  currentDelay,
  liveCount,
  onGroupDelay,
  isOverlay = false,
  suppressPress = false,
  sortableRef,
  sortableAttributes,
  sortableListeners
}) => {
  const { t } = useI18n()
  const delayThresholds = useAppStore(
    useShallow((state) => state.appConfig?.delayThresholds ?? DEFAULT_DELAY_THRESHOLDS)
  )
  const groupDisplayName = normalizeNodeName(group.name)
  const currentProxyName = normalizeNodeName(group.now)
  const currentProxyIcon = getCurrentProxyIcon(group)
  const resolvedCurrentProxyIcon = useResolvedImageSrc(currentProxyIcon, { resolveRemote: true })

  const totalCount = (group.all || []).length
  const delayColor = getDelayColorClass(currentDelay, delayThresholds, 'text-foreground/65')
  const statusDotClass = getGroupStatusDotClass(liveCount, totalCount)
  const autoGroup = isAutoGroupType(group.type)

  const body = (
    <CardBody className="w-full px-4 py-3 flex flex-col gap-2">
      <div className="flex min-w-0 items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <GroupIconBadge
            icon={group.icon}
            fallbackFlag={groupDisplayName.flag}
            active={active}
            size="lg"
          />
          <span
            className="min-w-0 truncate text-[15px] font-bold tracking-tight leading-5 text-foreground"
            title={group.name}
          >
            {groupDisplayName.label || group.name}
          </span>
          {autoGroup && (
            <span className="shrink-0 rounded-md bg-primary/10 dark:bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-primary">
              {group.type}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center justify-end gap-1.5">
          <div
            className="flex shrink-0 items-center"
            onClick={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
          >
            <Button
              variant="light"
              color={delaying ? 'primary' : 'default'}
              size="sm"
              isIconOnly
              radius="lg"
              aria-label={t('proxies.testGroup')}
              title={t('proxies.testGroup')}
              className={`h-6 w-6 min-w-6 rounded-lg text-foreground/65 hover:text-primary hover:bg-primary/10 transition-opacity duration-150 ${
                delaying || active
                  ? 'opacity-100'
                  : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100'
              }`}
              onPress={onGroupDelay}
              isDisabled={delaying}
            >
              {delaying ? (
                <div className="w-3.5 h-3.5 rounded-full border-2 border-primary/30 border-t-primary animate-spin" />
              ) : (
                <Gauge className="text-[14px]" />
              )}
            </Button>
          </div>

          <span
            className={`shrink-0 text-sm font-bold font-mono tabular-nums leading-5 ${delayColor}`}
          >
            {currentDelay === -1
              ? '--'
              : currentDelay === 0
                ? t('proxies.timeout')
                : currentDelay}
            {currentDelay !== -1 && currentDelay !== 0 && (
              <span className="text-[10px] font-medium text-foreground/65 ml-0.5">ms</span>
            )}
          </span>
        </div>
      </div>

      <div className="flex min-w-0 items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 shrink-0">
          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${statusDotClass}`} />
          <span className="text-xs font-mono tabular-nums text-foreground/70">
            {liveCount}
            <span className="opacity-45 mx-0.5">/</span>
            {totalCount}
          </span>
        </div>

        <div className="flex items-center justify-end gap-1.5 min-w-0 max-w-[72%]">
          {resolvedCurrentProxyIcon.src && !resolvedCurrentProxyIcon.failed ? (
            <img
              className="w-3.5 h-3.5 shrink-0 object-contain"
              src={resolvedCurrentProxyIcon.src}
              alt=""
              onError={resolvedCurrentProxyIcon.onError}
            />
          ) : (
            <CountryFlag flag={currentProxyName.flag} />
          )}
          <span
            className={`min-w-0 truncate text-xs font-medium leading-4 transition-colors duration-150 ${
              currentDelay === 0
                ? 'text-foreground/60'
                : 'text-foreground/80 group-hover:text-foreground'
            }`}
            title={group.now}
          >
            {currentProxyName.label}
          </span>
        </div>
      </div>
    </CardBody>
  )

  const sortableKeyDown = sortableListeners?.onKeyDown as
    | React.KeyboardEventHandler<HTMLDivElement>
    | undefined

  return (
    <Card
      as="div"
      data-proxy-group-card={isOverlay ? undefined : 'true'}
      disableRipple
      fullWidth
      shadow="none"
      radius="lg"
      className={`group relative overflow-hidden border antialiased ${
        active ? CARD_STYLES.PROXY_ITEM_SELECTED : CARD_STYLES.PROXY_ITEM_CARD
      } ${
        isOverlay
          ? 'pointer-events-none select-none scale-[1.025] ring-1 ring-primary/35 dark:ring-primary/45 shadow-[0_14px_34px_rgba(0,0,0,0.14),0_2px_8px_rgba(0,0,0,0.06)] dark:shadow-[0_18px_42px_rgba(0,0,0,0.55),0_2px_10px_rgba(0,0,0,0.3)] backdrop-blur-md transition-transform duration-150 ease-out'
          : 'cursor-pointer'
      }`}
    >
      {isOverlay ? (
        body
      ) : (
        <div
          ref={sortableRef}
          {...sortableAttributes}
          {...sortableListeners}
          onClick={() => {
            if (suppressPress) return
            onOpen()
          }}
          onKeyDown={(event) => {
            sortableKeyDown?.(event)
            if (event.defaultPrevented || suppressPress) return
            if (event.key === 'Enter') {
              event.preventDefault()
              onOpen()
            }
          }}
          className="w-full h-full rounded-[inherit] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary"
        >
          {body}
        </div>
      )}
    </Card>
  )
}

const ProxyGroupCardComponent: React.FC<Props> = (props) => {
  const { attributes, listeners, setNodeRef, wrapperStyle, suppressPress } = useSortableCard({
    id: props.group.name,
    useOverlay: true
  })

  return (
    <div style={wrapperStyle}>
      <ProxyGroupCardView
        {...props}
        suppressPress={suppressPress}
        sortableRef={setNodeRef}
        sortableAttributes={attributes}
        sortableListeners={listeners}
      />
    </div>
  )
}

export const ProxyGroupCardOverlay: React.FC<Props> = (props) => (
  <div className="cursor-grabbing">
    <ProxyGroupCardView {...props} isOverlay />
  </div>
)

export const ProxyGroupCard = memo(ProxyGroupCardComponent, (prev, next) => {
  return (
    prev.active === next.active &&
    prev.delaying === next.delaying &&
    prev.currentDelay === next.currentDelay &&
    prev.liveCount === next.liveCount &&
    prev.group.name === next.group.name &&
    prev.group.type === next.group.type &&
    prev.group.icon === next.group.icon &&
    prev.group.now === next.group.now &&
    getCurrentProxyIcon(prev.group) === getCurrentProxyIcon(next.group) &&
    prev.group.all?.length === next.group.all?.length
  )
})
