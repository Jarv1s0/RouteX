import React, { useEffect, useMemo, useState } from 'react'
import { Accordion, AccordionItem, Button, Chip, ScrollShadow } from '@heroui/react'
import { CircleCheck, Layers, RefreshCw, X } from 'lucide-react'
import EmptyState from '@renderer/components/base/empty-state'
import { DEFAULT_DELAY_THRESHOLDS } from '@shared/defaults/app'
import { useAppConfigShallowSelector } from './hooks/use-app-config'
import { useControledMihomoConfigShallowSelector } from './hooks/use-controled-mihomo-config'
import { useGroups } from './hooks/use-groups'
import { subscribeDesktopTraffic } from './api/mihomo'
import { calcTraffic } from './utils/calc'
import { useI18n } from './i18n'
import {
  getBoundedDelayChipClassName,
  getBoundedDelayColor
} from './utils/delay-color'
import { useTrayActions } from './hooks/use-tray-actions'
import { handleKeyboardActivate } from './utils/keyboard'
import {
  formatDelayLabel,
  getGroupCurrentDelay,
  getProxyDisplayDelay
} from './utils/proxy-delay'

import AppSwitch from '@renderer/components/base/app-switch'
interface TrafficData {
  up: number
  down: number
}

const TrayTrafficBar: React.FC = React.memo(() => {
  const [traffic, setTraffic] = useState<TrafficData>({ up: 0, down: 0 })

  useEffect(() => {
    return subscribeDesktopTraffic((info) => {
      setTraffic((prev) => (prev.up === info.up && prev.down === info.down ? prev : info))
    }, true)
  }, [])

  return (
    <div className="flex items-center justify-center gap-3 border-b border-default-200/70 bg-[linear-gradient(90deg,rgba(14,165,233,0.08),rgba(56,189,248,0.03),rgba(59,130,246,0.08))] px-4 py-3 dark:border-white/[0.06] dark:bg-[linear-gradient(90deg,rgba(56,198,217,0.06),rgba(255,255,255,0.01),rgba(167,153,226,0.06))]">
      <div className="flex items-center gap-1.5 rounded-full bg-white/72 px-3 py-1 shadow-sm dark:border dark:border-white/[0.065] dark:bg-[#1B1F26]/90">
        <span className="text-xs text-[var(--rt-traffic-up)]">↑</span>
        <span className="font-mono text-xs font-semibold">{calcTraffic(traffic.up)}/s</span>
      </div>
      <div className="flex items-center gap-1.5 rounded-full bg-white/72 px-3 py-1 shadow-sm dark:border dark:border-white/[0.065] dark:bg-[#1B1F26]/90">
        <span className="text-xs text-[var(--rt-traffic-down)]">↓</span>
        <span className="font-mono text-xs font-semibold">{calcTraffic(traffic.down)}/s</span>
      </div>
    </div>
  )
})
TrayTrafficBar.displayName = 'TrayTrafficBar'

const TrayMenuApp: React.FC = () => {
  const { t } = useI18n()
  const { groups } = useGroups()
  const { sysProxyEnabled, delayThresholds } = useAppConfigShallowSelector((appConfig) => ({
    sysProxyEnabled: appConfig?.sysProxy?.enable ?? false,
    delayThresholds: appConfig?.delayThresholds ?? DEFAULT_DELAY_THRESHOLDS
  }))
  const { tunEnabled, mode } = useControledMihomoConfigShallowSelector((config) => ({
    tunEnabled: config?.tun?.enable ?? false,
    mode: config?.mode
  }))
  const modeOptions = useMemo(
    () =>
      [
        { key: 'rule', label: t('outbound.rule') },
        { key: 'global', label: t('outbound.global') },
        { key: 'direct', label: t('outbound.direct') }
      ] as const,
    [t]
  )

  const {
    busyAction,
    testingGroup,
    showFloating,
    handleClose,
    handleRefresh,
    handleShowMainWindow,
    handleToggleFloating,
    handleToggleSysProxy,
    handleToggleTun,
    handleChangeMode,
    handleQuitApp,
    handleTestDelay,
    handleSelectProxy
  } = useTrayActions()

  const defaultExpandedKeys = useMemo(() => {
    if (!groups) return []
    return groups.slice(0, 3).map((g) => g.name)
  }, [groups])

  return (
    <div className="traymenu-shell flex h-screen w-screen p-3">
      <div className="traymenu-panel flex h-full w-full flex-col overflow-hidden rounded-[26px] border border-white/55 bg-content1/92 shadow-[0_28px_90px_rgba(15,23,42,0.28)] backdrop-blur-[22px] dark:border-white/[0.09] dark:bg-[#13161C]/94 dark:shadow-[0_28px_80px_rgba(0,0,0,0.72)]">
        <div className="flex items-center justify-between border-b border-default-200/70 bg-[linear-gradient(180deg,rgba(255,255,255,0.92),rgba(248,250,252,0.72))] px-4 py-3 dark:border-white/[0.06] dark:bg-[linear-gradient(180deg,rgba(255,255,255,0.035),rgba(255,255,255,0.008))]">
          <div className="flex items-center gap-2">
            <div className="h-2.5 w-2.5 rounded-full bg-primary shadow-[0_0_16px_rgba(14,165,233,0.65)]" />
            <div className="flex flex-col leading-none">
              <span className="text-[13px] font-semibold tracking-[0.14em] text-foreground/75 uppercase">
                RouteX
              </span>
              <span className="mt-1 text-[15px] font-semibold text-foreground">
                {t('tray.title')}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <Button
              size="sm"
              variant="light"
              isIconOnly
              aria-label={t('common.refresh')}
              title={t('common.refresh')}
              onPress={handleRefresh}
              className="h-8 min-w-8 w-8 rounded-full bg-white/65 text-foreground/85 shadow-sm hover:bg-white dark:bg-white/[0.05] dark:hover:bg-white/[0.09]"
            >
              <RefreshCw className="text-[14px]" />
            </Button>
            <Button
              size="sm"
              variant="light"
              isIconOnly
              aria-label={t('common.close')}
              title={t('common.close')}
              onPress={handleClose}
              className="h-8 min-w-8 w-8 rounded-full bg-white/65 text-foreground/85 shadow-sm hover:bg-danger/10 hover:text-danger dark:bg-white/[0.05] dark:hover:bg-danger/15"
            >
              <X className="text-[14px]" />
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 border-b border-default-200/70 bg-default-50/55 px-4 py-3 dark:border-white/[0.06] dark:bg-white/[0.02]">
          <Button
            size="sm"
            variant="flat"
            onPress={handleShowMainWindow}
            isLoading={busyAction === 'main-window'}
            className="rounded-2xl bg-white/75 font-medium text-foreground shadow-sm hover:bg-white dark:bg-white/[0.055] dark:hover:bg-white/[0.095]"
          >
            {t('tray.showMainWindow')}
          </Button>
          <Button
            size="sm"
            variant={showFloating ? 'solid' : 'flat'}
            onPress={handleToggleFloating}
            isLoading={busyAction === 'floating-window'}
            className={`rounded-2xl font-medium shadow-sm ${showFloating ? '' : 'bg-white/75 text-foreground hover:bg-white dark:bg-white/[0.055] dark:hover:bg-white/[0.095]'}`}
          >
            {showFloating ? t('tray.closeFloatingWindow') : t('tray.showFloatingWindow')}
          </Button>
          <div className="flex items-center justify-between rounded-2xl border border-default-200/70 bg-white/78 px-3 py-2 shadow-sm dark:border-white/[0.065] dark:bg-[#1B1F26]/90">
            <span className="text-xs font-medium">{t('sidebar.sysProxy')}</span>
            <AppSwitch
              size="sm"
              aria-label={t('sidebar.sysProxy')}
              isSelected={sysProxyEnabled}
              isDisabled={busyAction !== null}
              onValueChange={handleToggleSysProxy}
            />
          </div>
          <div className="flex items-center justify-between rounded-2xl border border-default-200/70 bg-white/78 px-3 py-2 shadow-sm dark:border-white/[0.065] dark:bg-[#1B1F26]/90">
            <span className="text-xs font-medium">{t('sidebar.tun')}</span>
            <AppSwitch
              size="sm"
              aria-label={t('sidebar.tun')}
              isSelected={tunEnabled}
              isDisabled={busyAction !== null}
              onValueChange={handleToggleTun}
            />
          </div>
        </div>

        <div className="border-b border-default-200/70 bg-default-50/45 px-4 py-3 dark:border-white/[0.06] dark:bg-white/[0.015]">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-[0.14em] text-foreground/75">
              {t('tray.outboundMode')}
            </span>
            <Button
              size="sm"
              variant="light"
              className="h-7 min-w-0 rounded-full bg-white/65 px-3 text-xs font-medium text-foreground/85 hover:bg-danger/10 hover:text-danger dark:bg-white/[0.05] dark:hover:bg-danger/15"
              onPress={handleQuitApp}
              isLoading={busyAction === 'quit-app'}
            >
              {t('common.quit')}
            </Button>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {modeOptions.map((option) => {
              const isActive = mode === option.key
              return (
                <Button
                  key={option.key}
                  size="sm"
                  variant={isActive ? 'solid' : 'flat'}
                  color={isActive ? 'primary' : 'default'}
                  className={`min-w-0 rounded-2xl font-medium ${isActive ? '' : 'bg-white/78 text-foreground hover:bg-white dark:bg-white/[0.055] dark:hover:bg-white/[0.095]'}`}
                  isDisabled={busyAction !== null || !mode}
                  isLoading={busyAction === `mode-${option.key}`}
                  onPress={() => handleChangeMode(option.key)}
                >
                  {option.label}
                </Button>
              )
            })}
          </div>
        </div>

        <TrayTrafficBar />

        <ScrollShadow className="traymenu-scroll flex-1 overflow-y-auto px-2 pb-2 pt-1">
          {!groups || groups.length === 0 ? (
            <EmptyState compact icon={<Layers />} title={t('common.noData')} />
          ) : (
            <Accordion
              selectionMode="multiple"
              defaultExpandedKeys={defaultExpandedKeys}
              className="px-1"
              itemClasses={{
                base: 'py-0',
                title: 'text-sm font-medium',
                trigger:
                  'rounded-2xl border border-transparent px-3 py-2.5 data-[hover=true]:border-default-200/80 data-[hover=true]:bg-white/80 dark:data-[hover=true]:border-white/[0.08] dark:data-[hover=true]:bg-white/[0.055]',
                content: 'pt-0 pb-2'
              }}
            >
              {groups.map((group) => {
                const groupDelay = getGroupCurrentDelay(group)
                return (
                <AccordionItem
                  key={group.name}
                  aria-label={group.name}
                  title={
                    <div className="flex w-full items-center justify-between gap-2 pr-2 min-w-0">
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <span className="truncate" title={group.name}>
                          {group.name}
                        </span>
                        <Chip size="sm" variant="flat" className="h-4 shrink-0 text-[10px]">
                          {group.type}
                        </Chip>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <div
                          className="flex items-center"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <Button
                            size="sm"
                            variant="light"
                            isIconOnly
                            aria-label={t('proxies.testGroup')}
                            title={t('proxies.testGroup')}
                            isLoading={testingGroup === group.name}
                            onPress={() => handleTestDelay(group.name, group.testUrl)}
                            className="h-6 min-w-6 w-6 rounded-full bg-white/70 shadow-sm hover:bg-white dark:bg-white/[0.055] dark:hover:bg-white/[0.1]"
                          >
                            <RefreshCw className="text-xs" />
                          </Button>
                        </div>
                        <Chip
                          size="sm"
                          color={getBoundedDelayColor(
                            groupDelay,
                            delayThresholds.good,
                            delayThresholds.fair
                          )}
                          variant="flat"
                          className={`h-5 min-w-[56px] rounded-full text-[10px] ${getBoundedDelayChipClassName(
                            groupDelay,
                            delayThresholds.good,
                            delayThresholds.fair
                          )}`}
                        >
                          {formatDelayLabel(groupDelay)}
                        </Chip>
                      </div>
                    </div>
                  }
                >
                  <div className="flex flex-col gap-1.5 pl-2 pr-1 pt-1">
                    {group.all?.map((proxy) => {
                      const isActive = proxy.name === group.now
                      const delay = getProxyDisplayDelay(proxy)
                      return (
                        <div
                          key={proxy.name}
                          role="button"
                          tabIndex={0}
                          onClick={() => handleSelectProxy(group.name, proxy.name)}
                          onKeyDown={(event) =>
                            handleKeyboardActivate(event, () =>
                              handleSelectProxy(group.name, proxy.name)
                            )
                          }
                          className={`
                          flex cursor-pointer items-center justify-between rounded-2xl px-3 py-2
                          transition-colors duration-150
                          ${isActive ? 'border border-transparent bg-primary/[0.08] hover:bg-primary/[0.11] dark:border-primary/30 dark:bg-primary/[0.13] dark:hover:bg-primary/[0.17] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_4px_14px_rgba(0,0,0,0.28)]' : 'border border-transparent bg-white/54 hover:border-default-200/80 hover:bg-white/82 dark:border-white/[0.06] dark:bg-[#1B1F26]/78 dark:hover:border-white/[0.095] dark:hover:bg-[#222730]/92'}
                        `}
                        >
                          <div className="flex min-w-0 flex-1 items-center gap-2">
                            {isActive && (
                              <CircleCheck className="shrink-0 text-sm text-primary" />
                            )}
                            <span
                              className={`truncate text-xs ${isActive ? 'font-medium text-primary' : ''}`}
                            >
                              {proxy.name}
                            </span>
                          </div>
                          <Chip
                            size="sm"
                            color={getBoundedDelayColor(
                              delay,
                              delayThresholds.good,
                              delayThresholds.fair
                            )}
                            variant="flat"
                            className={`h-5 min-w-[52px] shrink-0 rounded-full text-[10px] ${getBoundedDelayChipClassName(
                              delay,
                              delayThresholds.good,
                              delayThresholds.fair
                            )}`}
                          >
                            {formatDelayLabel(delay)}
                          </Chip>
                        </div>
                      )
                    })}
                  </div>
                </AccordionItem>
                )
              })}
            </Accordion>
          )}
        </ScrollShadow>
      </div>
    </div>
  )
}

export default TrayMenuApp
