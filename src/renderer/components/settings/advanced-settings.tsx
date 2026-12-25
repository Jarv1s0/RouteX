import React, { useEffect, useState } from 'react'
import SettingCard from '../base/base-setting-card'
import SettingItem from '../base/base-setting-item'
import { Button, Chip, Tooltip } from '@heroui/react'

import { relaunchApp, resetAppConfig, openExternalUrl } from '@renderer/api/app'
import { useAppConfig } from '@renderer/hooks/use-app-config'
import { platform, version } from '@renderer/utils/init'
import { notifyError } from '@renderer/utils/notify'
import {
  ROUTEX_BUILD_COMMIT,
  ROUTEX_BUILD_NUMBER,
  ROUTEX_BUILD_VARIANT
} from '@shared/build'
import AppSwitch from '@renderer/components/base/app-switch'
import ConfirmModal from '../base/base-confirm'
import HelpTooltip from '../base/help-tooltip'
import { useI18n } from '@renderer/i18n'

import AppearanceConfig from './appearance-config'
import ShortcutConfigModal from './shortcut-config-modal'

const GitHubIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    width="1em"
    height="1em"
    fill="currentColor"
    aria-hidden="true"
    className={className}
  >
    <path d="M12 0.297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
  </svg>
)

const AdvancedSettings: React.FC = () => {
  const { t } = useI18n()
  const { appConfig, patchAppConfig } = useAppConfig()
  const disableGPU = appConfig?.disableGPU ?? false
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [showRestartConfirm, setShowRestartConfirm] = useState(false)
  const [isShortcutModalOpen, setIsShortcutModalOpen] = useState(false)
  const [pendingDisableGPU, setPendingDisableGPU] = useState(disableGPU)
  const isAutobuild = ROUTEX_BUILD_VARIANT === 'autobuild'
  const displayVersion = isAutobuild ? version.replace(/-autobuild\.\d+$/, '') : version
  const buildDetails = ROUTEX_BUILD_COMMIT ? `Commit: ${ROUTEX_BUILD_COMMIT}` : 'Autobuild'

  useEffect(() => {
    setPendingDisableGPU(disableGPU)
  }, [disableGPU])

  return (
    <div className="flex flex-col gap-2">
      {confirmOpen && (
        <ConfirmModal
          onChange={setConfirmOpen}
          title={t('settings.advanced.confirmResetTitle')}
          description={<>{t('settings.advanced.confirmResetDescription')}</>}
          confirmText={t('settings.advanced.confirmDelete')}
          cancelText={t('common.cancel')}
          confirmColor="danger"
          onConfirm={resetAppConfig}
        />
      )}
      {showRestartConfirm && (
        <ConfirmModal
          title={t('settings.system.restartTitle')}
          description={
            <div>
              <p>{t('settings.system.restartDescription')}</p>
            </div>
          }
          confirmText={t('settings.system.restart')}
          cancelText={t('common.cancel')}
          onChange={(open) => {
            if (!open) {
              setPendingDisableGPU(disableGPU)
            }
            setShowRestartConfirm(open)
          }}
          onConfirm={async () => {
            try {
              await patchAppConfig({ disableGPU: pendingDisableGPU })
              await relaunchApp()
            } catch (error) {
              notifyError(error)
            }
          }}
        />
      )}
      <ShortcutConfigModal isOpen={isShortcutModalOpen} onOpenChange={setIsShortcutModalOpen} />
      <AppearanceConfig />

      <SettingCard title={t('settings.advanced.more')}>
        <SettingItem title={t('settings.appearance.shortcutSettings')} divider>
          <Button
            size="sm"
            variant="flat"
            className="h-7 min-w-0 px-3 text-xs"
            onPress={() => setIsShortcutModalOpen(true)}
          >
            {t('settings.appearance.configure')}
          </Button>
        </SettingItem>
        {platform === 'win32' && (
          <SettingItem
            title={t('settings.system.disableGpu')}
            actions={<HelpTooltip content={t('settings.system.disableGpuHelp')} />}
            divider
          >
            <AppSwitch
              size="sm"
              isSelected={pendingDisableGPU}
              onValueChange={(v) => {
                setPendingDisableGPU(v)
                setShowRestartConfirm(true)
              }}
            />
          </SettingItem>
        )}

        <SettingItem
          title={t('settings.advanced.resetApp')}
          actions={<HelpTooltip content={t('settings.advanced.resetAppHelp')} />}
          divider
        >
          <Button
            size="sm"
            color="danger"
            variant="flat"
            className="h-7 min-w-0 px-3 text-xs"
            onPress={() => setConfirmOpen(true)}
          >
            {t('common.reset')}
          </Button>
        </SettingItem>

        <SettingItem
          title={t('settings.advanced.appVersion')}
          actions={
            <Button
              isIconOnly
              size="sm"
              variant="light"
              className="-ml-1 h-7 w-7 min-w-0"
              aria-label={t('page.settings.github')}
              title={t('page.settings.github')}
              onPress={() => openExternalUrl('https://github.com/Jarv1s0/RouteX')}
            >
              <GitHubIcon className="text-lg" />
            </Button>
          }
        >
          {isAutobuild ? (
            <Tooltip content={buildDetails} placement="top">
              <div className="flex items-center gap-2 text-foreground/85">
                <span>v{displayVersion}</span>
                <Chip size="sm" color="warning" variant="flat" className="h-5 px-0 text-[10px]">
                  AUTOBUILD
                </Chip>
                {ROUTEX_BUILD_NUMBER && (
                  <span className="font-mono text-sm tabular-nums">#{ROUTEX_BUILD_NUMBER}</span>
                )}
              </div>
            </Tooltip>
          ) : (
            <div className="text-foreground/85">v{version}</div>
          )}
        </SettingItem>
      </SettingCard>
    </div>
  )
}

export default AdvancedSettings
