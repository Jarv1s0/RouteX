import { Button, Card, CardBody, Spinner } from '@heroui/react'
import { mihomoUnfixedProxy } from '@renderer/api/mihomo'
import { CARD_STYLES } from '@renderer/utils/card-styles'
import React, { useEffect, useMemo, useState, memo } from 'react'
import { Pin } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import { useAppStore } from '@renderer/store/use-app-store'
import { getProxyDisplayDelay, getResolvedProxyTarget } from '@renderer/utils/proxy-delay'
import { useI18n } from '@renderer/i18n'
import { getDelayColorClass } from '@renderer/utils/delay-color'
import FlaggedName from '@renderer/components/base/flagged-name'
import { getFlag } from '@renderer/utils/flags'
import CountryFlag from '@renderer/components/base/country-flag'
import { DEFAULT_DELAY_THRESHOLDS } from '../../../../shared/defaults/app'

interface Props {
  mutateProxies: () => void
  onProxyDelay: (proxy: string, url?: string) => Promise<void>
  proxyDisplayLayout: 'hidden' | 'single' | 'double'
  proxy: ControllerProxiesDetail | ControllerGroupDetail
  group: ControllerMixedGroup
  delayVersion: string
  onSelect: (group: string, proxy: string) => void
  selected: boolean
  index?: number
}

// 检查是否是子组（有 all 属性且是数组）
const isSubGroup = (
  proxy: ControllerProxiesDetail | ControllerGroupDetail
): proxy is ControllerGroupDetail => {
  return (
    'all' in proxy &&
    Array.isArray((proxy as ControllerGroupDetail).all) &&
    (proxy as ControllerGroupDetail).all.length > 0
  )
}

function getProxyNow(proxy: ControllerProxiesDetail | ControllerGroupDetail): string | undefined {
  return 'now' in proxy ? proxy.now : undefined
}

function getProxyTestUrl(
  proxy: ControllerProxiesDetail | ControllerGroupDetail
): string | undefined {
  return 'testUrl' in proxy ? proxy.testUrl : undefined
}

const ProxyItemComponent: React.FC<Props> = (props) => {
  const {
    mutateProxies,
    proxyDisplayLayout,
    group,
    proxy,
    selected,
    onSelect,
    onProxyDelay,
    delayVersion
  } = props

  const { t } = useI18n()
  const delayThresholds = useAppStore(
    useShallow((state) => state.appConfig?.delayThresholds ?? DEFAULT_DELAY_THRESHOLDS)
  )

  const displayDelay = useMemo(() => getProxyDisplayDelay(proxy), [proxy, delayVersion])

  // 如果是子组，获取当前选中节点的信息和延迟
  const subGroupInfo = useMemo(() => {
    if (!isSubGroup(proxy)) return null
    const subGroup = proxy as ControllerGroupDetail
    return {
      now: subGroup.now,
      nodeCount: subGroup.all.length
    }
  }, [proxy, delayVersion])

  const [loading, setLoading] = useState(false)
  const [proxyIconFailed, setProxyIconFailed] = useState(false)

  useEffect(() => {
    setProxyIconFailed(false)
  }, [proxy.icon])

  function delayText(delay: number): string {
    if (delay === -1) return t('proxies.test')
    if (delay === 0) return t('proxies.timeout')
    return delay.toString()
  }

  const onDelay = (): void => {
    setLoading(true)
    const target = getResolvedProxyTarget(proxy)
    const testUrl = isSubGroup(proxy) ? (proxy.testUrl ?? group.testUrl) : group.testUrl
    void onProxyDelay(target?.name ?? proxy.name, testUrl).finally(() => {
      setLoading(false)
    })
  }

  const fixed = group.fixed && group.fixed === proxy.name
  const groupFlag = subGroupInfo ? getFlag(proxy.name) : ''
  const currentNodeFlag = getFlag(subGroupInfo ? subGroupInfo.now : proxy.name)
  const showNodeFlag = subGroupInfo
    ? !groupFlag || groupFlag !== currentNodeFlag
    : !proxy.icon?.trim() || proxyIconFailed

  return (
    <Card
      as="div"
      onPress={() => onSelect(group.name, proxy.name)}
      isPressable
      fullWidth
      shadow="none"
      className={`group relative overflow-hidden border antialiased
        ${
          fixed
            ? CARD_STYLES.PROXY_ITEM_FIXED
            : selected
              ? CARD_STYLES.PROXY_ITEM_SELECTED
              : CARD_STYLES.PROXY_ITEM_CARD
        }
        ${displayDelay === 0 ? 'grayscale-[35%] hover:grayscale-0' : ''}
      `}
      radius="lg"
    >
      <CardBody className="py-2 px-2.5">
        <div
          className={`flex ${proxyDisplayLayout === 'double' ? 'flex-col gap-1' : 'justify-between items-center'}`}
        >
          {proxyDisplayLayout === 'double' ? (
            <>
              <div className="flex min-w-0 items-center justify-between gap-1.5">
                <div className="flex min-w-0 flex-1 items-center gap-1.5">
                  {subGroupInfo && (
                    <>
                      <span className="flex h-4 w-4 shrink-0 items-center justify-center">
                        {proxy.icon && !proxyIconFailed && (
                          <img
                            className={`h-4 w-4 object-contain drop-shadow-sm transition-transform duration-150 ease-out group-hover:scale-[1.06] motion-reduce:transition-none ${displayDelay === 0 ? 'opacity-50' : ''}`}
                            src={proxy.icon}
                            alt=""
                            onError={(e) => {
                              ;(e.target as HTMLImageElement).style.display = 'none'
                              setProxyIconFailed(true)
                            }}
                          />
                        )}
                        {(!proxy.icon?.trim() || proxyIconFailed) && (
                          <CountryFlag flag={groupFlag} />
                        )}
                      </span>
                      <FlaggedName
                        name={proxy.name}
                        className="min-w-0 truncate text-[12.5px] font-semibold text-foreground"
                        showFlag={false}
                        title={proxy.name}
                      />
                    </>
                  )}
                  <span className="shrink-0 text-[10px] font-medium uppercase tracking-wide text-foreground/65">
                    {proxy.type === 'Compatible' ? 'Direct' : proxy.type}
                  </span>
                </div>
                <div
                  className="flex shrink-0 items-center justify-center gap-1"
                  onClick={(event) => event.stopPropagation()}
                >
                  {fixed && (
                    <Button
                      isIconOnly
                      aria-label={t('proxies.unfix')}
                      title={t('proxies.unfix')}
                      color="danger"
                      onPress={async () => {
                        await mihomoUnfixedProxy(group.name)
                        mutateProxies()
                      }}
                      variant="flat"
                      className="h-[26px] w-[26px] min-w-[26px] p-0 text-xs"
                    >
                      <Pin className="text-xs" />
                    </Button>
                  )}
                  <Button
                    title={proxy.type}
                    isDisabled={loading}
                    onPress={onDelay}
                    variant="light"
                    className="h-[26px] min-w-[48px] px-2 p-0 text-[11.5px] font-mono font-bold tracking-tight hover:bg-default-100/50 dark:hover:bg-white/[0.08] transition-all"
                  >
                    {loading ? (
                      <Spinner size="sm" color="current" classNames={{ wrapper: 'w-3.5 h-3.5' }} />
                    ) : (
                      <span
                        className={getDelayColorClass(
                          displayDelay,
                          delayThresholds,
                          'text-foreground/75'
                        )}
                      >
                        {delayText(displayDelay)}
                      </span>
                    )}
                  </Button>
                </div>
              </div>
              <div className="flex min-w-0 items-center gap-1.5">
                {subGroupInfo ? (
                  <span className="flex h-4 w-4 shrink-0 items-center justify-center">
                    {showNodeFlag && <CountryFlag flag={currentNodeFlag} />}
                  </span>
                ) : (
                  <>
                    {proxy.icon && !proxyIconFailed && (
                      <img
                        className={`h-4 w-4 shrink-0 object-contain drop-shadow-sm transition-transform duration-150 ease-out group-hover:scale-[1.06] motion-reduce:transition-none ${displayDelay === 0 ? 'opacity-50' : ''}`}
                        src={proxy.icon}
                        alt=""
                        onError={(e) => {
                          ;(e.target as HTMLImageElement).style.display = 'none'
                          setProxyIconFailed(true)
                        }}
                      />
                    )}
                    {(!proxy.icon?.trim() || proxyIconFailed) && (
                      <CountryFlag flag={currentNodeFlag} />
                    )}
                  </>
                )}
                <FlaggedName
                  name={subGroupInfo ? subGroupInfo.now : proxy.name}
                  className={`min-w-0 flex-1 font-medium text-[12.5px] ${displayDelay === 0 ? 'text-foreground/60' : 'text-foreground/85'}`}
                  showFlag={false}
                  title={subGroupInfo ? subGroupInfo.now : proxy.name}
                />
              </div>
            </>
          ) : (
            <>
              <div className="flex-1 min-w-0 overflow-hidden whitespace-nowrap text-sm flex items-center gap-1.5">
                {proxy.icon && (
                  <img
                    className={`w-4 h-4 shrink-0 object-contain drop-shadow-sm dark:drop-shadow-[0_0_1px_rgba(255,255,255,0.22)] transition-transform duration-150 ease-out group-hover:scale-[1.06] motion-reduce:transition-none ${displayDelay === 0 ? 'opacity-50' : ''}`}
                    src={proxy.icon}
                    alt=""
                    onError={(e) => {
                      ;(e.target as HTMLImageElement).style.display = 'none'
                      setProxyIconFailed(true)
                    }}
                  />
                )}
                <FlaggedName
                  name={proxy.name === 'COMPATIBLE' ? 'DIRECT' : proxy.name}
                  className={`min-w-0 flex-1 font-semibold text-[13px] ${displayDelay === 0 ? 'text-foreground/60' : 'text-foreground'}`}
                  showFlag={!proxy.icon?.trim() || proxyIconFailed}
                  title={proxy.name}
                />
                {proxyDisplayLayout === 'single' && (
                  <span
                    className="ml-2 inline-flex h-[18px] items-center rounded bg-default-100/80 dark:border dark:border-white/[0.06] dark:bg-white/[0.05] px-1.5 text-[9px] font-bold uppercase tracking-wider text-foreground/75"
                    title={proxy.type}
                  >
                    {proxy.type === 'Compatible' ? 'Direct' : proxy.type}
                  </span>
                )}
                {subGroupInfo && (
                  <>
                    <span className="text-foreground/40 text-[10px] ml-2">|</span>
                    <FlaggedName
                      name={subGroupInfo.now}
                      className="ml-1.5 min-w-0 truncate text-[11.5px] font-medium text-foreground/75"
                      showFlag
                      title={subGroupInfo.now}
                    />
                  </>
                )}
              </div>
              <div
                className="flex items-center gap-1 shrink-0 pl-2"
                onClick={(event) => event.stopPropagation()}
              >
                {fixed && (
                  <div className="flex items-center">
                    <Button
                      isIconOnly
                      aria-label={t('proxies.unfix')}
                      title={t('proxies.unfix')}
                      color="danger"
                      onPress={async () => {
                        await mihomoUnfixedProxy(group.name)
                        mutateProxies()
                      }}
                      variant="flat"
                      className="h-[26px] w-[26px] min-w-[26px] p-0 text-xs"
                    >
                      <Pin className="text-xs" />
                    </Button>
                  </div>
                )}
                <div className="flex items-center">
                  <Button
                    title={proxy.type}
                    isDisabled={loading}
                    onPress={onDelay}
                    variant="light"
                    className="h-[26px] min-w-[48px] px-2 p-0 text-[11.5px] font-mono font-bold tracking-tight hover:bg-default-100/50 dark:hover:bg-white/[0.08] transition-all"
                  >
                    {loading ? (
                      <Spinner size="sm" color="current" classNames={{ wrapper: 'w-3.5 h-3.5' }} />
                    ) : (
                      <span
                        className={getDelayColorClass(
                          displayDelay,
                          delayThresholds,
                          'text-foreground/75'
                        )}
                      >
                        {delayText(displayDelay)}
                      </span>
                    )}
                  </Button>
                </div>
              </div>
            </>
          )}
        </div>
      </CardBody>
    </Card>
  )
}

const ProxyItem = memo(ProxyItemComponent, (prev, next) => {
  // 精细化阻断不必要渲染。比如测速或者选择了其他节点，不要带动我这颗没变的节点重绘
  const prevDelay = getProxyDisplayDelay(prev.proxy)
  const nextDelay = getProxyDisplayDelay(next.proxy)

  return (
    prev.selected === next.selected &&
    prev.proxyDisplayLayout === next.proxyDisplayLayout &&
    prev.delayVersion === next.delayVersion &&
    prev.group.fixed === next.group.fixed &&
    prev.group.name === next.group.name &&
    prev.group.testUrl === next.group.testUrl &&
    getProxyTestUrl(prev.proxy) === getProxyTestUrl(next.proxy) &&
    prev.proxy.name === next.proxy.name &&
    prev.proxy.type === next.proxy.type &&
    prev.proxy.icon === next.proxy.icon &&
    getProxyNow(prev.proxy) === getProxyNow(next.proxy) &&
    prevDelay === nextDelay &&
    prev.index === next.index
  )
})

export default ProxyItem
