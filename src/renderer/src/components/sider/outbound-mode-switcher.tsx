import { Dropdown, DropdownItem, DropdownMenu, DropdownTrigger } from '@heroui/react'
import { useAppConfig } from '@renderer/hooks/use-app-config'
import { useControledMihomoConfig } from '@renderer/hooks/use-controled-mihomo-config'
import { useGroupsStore } from '@renderer/store/use-groups-store'
import { CARD_STYLES } from '@renderer/utils/card-styles'
import { SEND, sendIpc } from '@renderer/utils/ipc-channels'
import { ChevronDown, Globe, Split, Zap } from 'lucide-react'
import clsx from 'clsx'
import { useState } from 'react'
import { useI18n, type TranslationKey } from '@renderer/i18n'
import { applyOutboundModeChange } from '@renderer/utils/outbound-mode'
import { notifyError } from '@renderer/utils/notify'

const OUTBOUND_MODES = [
  {
    key: 'rule',
    labelKey: 'outbound.rule',
    icon: Split,
    colorClass: 'text-primary'
  },
  {
    key: 'global',
    labelKey: 'outbound.global',
    icon: Globe,
    colorClass: 'text-rose-500 dark:text-rose-400'
  },
  {
    key: 'direct',
    labelKey: 'outbound.direct',
    icon: Zap,
    colorClass: 'text-emerald-600 dark:text-emerald-400'
  }
] as const

const OutboundModeSwitcher: React.FC = () => {
  const { t } = useI18n()
  const { controledMihomoConfig, patchControledMihomoConfig } = useControledMihomoConfig()
  const { appConfig } = useAppConfig()
  const { autoCloseConnection = true } = appConfig || {}
  const { mode } = controledMihomoConfig || {}
  const [switching, setSwitching] = useState(false)

  const onChangeMode = async (newMode: OutboundMode): Promise<void> => {
    if (!mode || mode === newMode || switching) return

    setSwitching(true)
    try {
      const success = await applyOutboundModeChange({
        currentMode: mode,
        nextMode: newMode,
        autoCloseConnection,
        persistMode: async (nextMode) => {
          await patchControledMihomoConfig({ mode: nextMode })
          return true
        }
      })
      if (!success) return
      void useGroupsStore.getState().fetchGroups()
      sendIpc(SEND.updateTrayMenu)
    } catch (error) {
      notifyError(error, { title: t('common.updateConfigFailed') })
    } finally {
      setSwitching(false)
    }
  }

  if (!mode) return null

  const activeMode = OUTBOUND_MODES.find((m) => m.key === mode) || OUTBOUND_MODES[0]
  const ActiveIcon = activeMode.icon

  return (
    <Dropdown
      classNames={{
        ...CARD_STYLES.GLASS_DROPDOWN,
        content: `${CARD_STYLES.GLASS_DROPDOWN.content} !min-w-[116px] p-1`
      }}
      placement="bottom-end"
    >
      <DropdownTrigger>
        <button
          type="button"
          disabled={switching}
          className={clsx(
            'flex h-8 items-center gap-1.5 rounded-full pl-2.5 pr-2 cursor-pointer transition-[background-color,border-color,color] duration-150 select-none antialiased',
            CARD_STYLES.GLASS_CONTROL,
            '!bg-white/60 hover:!bg-white/80 !border-white/80 dark:!bg-white/[0.06] dark:hover:!bg-white/[0.1] dark:!border-white/12',
            activeMode.colorClass,
            switching && 'opacity-60 cursor-wait'
          )}
        >
          <ActiveIcon className="text-[13.5px] text-current" strokeWidth={2} />
          <span className="text-[12px] leading-none font-medium text-current">
            {t(activeMode.labelKey as TranslationKey)}
          </span>
          <ChevronDown className="text-[12px] text-current opacity-65" strokeWidth={2} />
        </button>
      </DropdownTrigger>
      <DropdownMenu
        aria-label="Outbound mode"
        className="min-w-0 p-0"
        itemClasses={{
          base: 'rounded-xl px-2.5 py-1.5 gap-2'
        }}
        selectionMode="single"
        disallowEmptySelection
        selectedKeys={new Set([mode])}
        onAction={(key) => {
          void onChangeMode(key as OutboundMode)
        }}
      >
        {OUTBOUND_MODES.map((m) => (
          <DropdownItem
            key={m.key}
            className={clsx(mode === m.key && clsx('font-medium', m.colorClass))}
            startContent={<m.icon className={clsx('text-base', m.colorClass)} />}
          >
            {t(m.labelKey as TranslationKey)}
          </DropdownItem>
        ))}
      </DropdownMenu>
    </Dropdown>
  )
}

export default OutboundModeSwitcher
