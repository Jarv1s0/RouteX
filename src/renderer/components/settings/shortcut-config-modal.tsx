import { notifyError } from '@renderer/utils/notify'
import React, { useState, useRef, KeyboardEvent } from 'react'
import { ModalBody, Button } from '@heroui/react'
import BaseModal, { BaseModalHeader } from '@renderer/components/base/base-modal'
import SecondaryModalFooter from '@renderer/components/base/secondary-modal-footer'
import {
  MODAL_SETTING_BODY_CLASSNAME,
  ModalSettingSection
} from '@renderer/components/base/modal-setting-section'
import { useAppConfig } from '@renderer/hooks/use-app-config'
import { SEND, sendIpc } from '@renderer/utils/ipc-channels'
import { platform } from '@renderer/utils/init'
import { registerShortcut } from '@renderer/api/app'
import { Check, X } from 'lucide-react'
import { useI18n } from '@renderer/i18n'

interface Props {
  isOpen: boolean
  onOpenChange: (isOpen: boolean) => void
}

const keyMap: Record<string, string> = {
  Backquote: '`',
  Backslash: '\\',
  BracketLeft: '[',
  BracketRight: ']',
  Comma: ',',
  Equal: '=',
  Minus: '-',
  Plus: 'PLUS',
  Period: '.',
  Quote: "'",
  Semicolon: ';',
  Slash: '/',
  Backspace: 'Backspace',
  CapsLock: 'Capslock',
  ContextMenu: 'Contextmenu',
  Space: 'Space',
  Tab: 'Tab',
  Convert: 'Convert',
  Delete: 'Delete',
  End: 'End',
  Help: 'Help',
  Home: 'Home',
  PageDown: 'Pagedown',
  PageUp: 'Pageup',
  Escape: 'Esc',
  PrintScreen: 'Printscreen',
  ScrollLock: 'Scrolllock',
  Pause: 'Pause',
  Insert: 'Insert',
  Suspend: 'Suspend'
}

const ShortcutRecorder: React.FC<{
  value: string
  action: string
  label: string
  patchAppConfig: (value: Partial<AppConfig>) => Promise<void>
}> = ({ value, action, label, patchAppConfig }) => {
  const { t } = useI18n()
  const [inputValue, setInputValue] = useState(value)
  const [isRecording, setIsRecording] = useState(false)
  const [saving, setSaving] = useState(false)
  const slotRef = useRef<HTMLDivElement>(null)

  const [previousValue, setPreviousValue] = useState(value)
  if (previousValue !== value) {
    setPreviousValue(value)
    setInputValue(value)
  }

  const commitShortcut = async (nextValue: string): Promise<void> => {
    setSaving(true)
    try {
      if (await registerShortcut(value, nextValue, action)) {
        await patchAppConfig({ [action]: nextValue })
        sendIpc(SEND.updateTrayMenu)
        setInputValue(nextValue)
        slotRef.current?.blur()
      } else {
        notifyError(t('settings.shortcut.registerFailed'))
      }
    } catch (error) {
      notifyError(error)
    } finally {
      setSaving(false)
    }
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.code === 'Escape') {
      event.preventDefault()
      setInputValue(value)
      slotRef.current?.blur()
      return
    }

    event.preventDefault()
    let code = event.code
    const key = event.key
    if (code === 'Backspace') {
      setInputValue('')
      return
    }

    const modifiers = [
      event.ctrlKey ? 'Ctrl' : '',
      event.shiftKey ? 'Shift' : '',
      event.metaKey ? (platform === 'darwin' ? 'Command' : 'Super') : '',
      event.altKey ? 'Alt' : ''
    ].filter(Boolean)

    if (code.startsWith('Key')) code = code.substring(3)
    else if (code.startsWith('Digit')) code = code.substring(5)
    else if (code.startsWith('Arrow')) code = code.substring(5)
    else if (key.startsWith('Arrow')) code = key.substring(5)
    else if (code.startsWith('Intl')) code = code.substring(4)
    else if (code.startsWith('Numpad')) code = key.length === 1 ? 'Num' + code.substring(6) : key
    else if (keyMap[code] !== undefined) code = keyMap[code]
    else if (!/F\d+/.test(code)) code = ''

    setInputValue([...modifiers, code].filter(Boolean).join('+'))
  }

  const isDirty = inputValue !== value
  const keys = inputValue ? inputValue.split('+').filter(Boolean) : []

  return (
    <div className="flex items-center gap-1.5">
      <div
        ref={slotRef}
        role="button"
        tabIndex={0}
        aria-label={label}
        onKeyDown={handleKeyDown}
        onFocus={() => setIsRecording(true)}
        onBlur={() => setIsRecording(false)}
        className={`flex h-7 min-w-[84px] cursor-pointer items-center justify-center gap-1 rounded-lg border px-2 text-xs outline-none transition-all select-none ${
          isRecording
            ? 'border-primary/70 bg-primary/[0.06] ring-2 ring-primary/15'
            : isDirty
              ? 'border-primary/45 bg-primary/[0.04]'
              : 'border-default-200/80 bg-default-100/70 hover:border-default-300/90 hover:bg-default-100 dark:border-white/[0.08] dark:bg-white/[0.04] dark:hover:border-white/[0.14] dark:hover:bg-white/[0.07]'
        }`}
      >
        {keys.length > 0 ? (
          <span className="flex items-center gap-1">
            {keys.map((k, idx) => (
              <React.Fragment key={keys.slice(0, idx + 1).join('+')}>
                {idx > 0 && <span className="text-[10px] text-foreground/35">+</span>}
                <kbd
                  className={`inline-flex h-[19px] min-w-[20px] items-center justify-center rounded border px-1.5 font-mono text-[11px] font-semibold leading-none ${
                    isDirty || isRecording
                      ? 'border-primary/35 bg-primary/12 text-primary'
                      : 'border-default-300/75 bg-white text-foreground/85 shadow-[0_1px_0_rgba(0,0,0,0.06)] dark:border-white/[0.12] dark:bg-white/[0.08] dark:text-foreground/90 dark:shadow-none'
                  }`}
                >
                  {k}
                </kbd>
              </React.Fragment>
            ))}
          </span>
        ) : (
          <span
            className={`text-xs ${
              isRecording ? 'font-medium text-primary' : 'text-foreground/45'
            }`}
          >
            {isRecording ? t('settings.shortcut.recording') : t('settings.shortcut.unset')}
          </span>
        )}
      </div>

      {isDirty && (
        <Button
          isIconOnly
          size="sm"
          variant="flat"
          color="primary"
          isLoading={saving}
          aria-label={t('common.save')}
          title={t('common.save')}
          className="h-7 w-7 min-w-7 rounded-lg"
          onPress={() => void commitShortcut(inputValue)}
        >
          <Check className="h-3.5 w-3.5" />
        </Button>
      )}

      {(value || inputValue) && (
        <Button
          isIconOnly
          size="sm"
          variant="light"
          isDisabled={saving}
          aria-label={t('settings.shortcut.clear')}
          title={t('settings.shortcut.clear')}
          className="h-7 w-7 min-w-7 rounded-lg text-foreground/45 hover:text-danger"
          onPress={() => {
            if (isDirty && !value) {
              setInputValue('')
            } else {
              void commitShortcut('')
            }
          }}
        >
          <X className="h-3.5 w-3.5" />
        </Button>
      )}
    </div>
  )
}

const ShortcutConfigModal: React.FC<Props> = ({ isOpen, onOpenChange }) => {
  const { t } = useI18n()
  const { appConfig, patchAppConfig } = useAppConfig()
  const {
    showWindowShortcut = '',
    showFloatingWindowShortcut = '',
    triggerSysProxyShortcut = '',
    triggerTunShortcut = '',
    ruleModeShortcut = '',
    globalModeShortcut = '',
    directModeShortcut = '',
    quitWithoutCoreShortcut = '',
    restartAppShortcut = ''
  } = appConfig || {}

  const groups = [
    {
      title: t('settings.shortcut.group.windowAndProxy'),
      items: [
        {
          title: t('settings.shortcut.toggleWindow'),
          action: 'showWindowShortcut',
          value: showWindowShortcut
        },
        {
          title: t('settings.shortcut.toggleFloating'),
          action: 'showFloatingWindowShortcut',
          value: showFloatingWindowShortcut
        },
        {
          title: t('settings.shortcut.toggleSysProxy'),
          action: 'triggerSysProxyShortcut',
          value: triggerSysProxyShortcut
        },
        {
          title: t('settings.shortcut.toggleTun'),
          action: 'triggerTunShortcut',
          value: triggerTunShortcut
        }
      ]
    },
    {
      title: t('settings.shortcut.group.outboundMode'),
      items: [
        {
          title: t('settings.shortcut.ruleMode'),
          action: 'ruleModeShortcut',
          value: ruleModeShortcut
        },
        {
          title: t('settings.shortcut.globalMode'),
          action: 'globalModeShortcut',
          value: globalModeShortcut
        },
        {
          title: t('settings.shortcut.directMode'),
          action: 'directModeShortcut',
          value: directModeShortcut
        }
      ]
    },
    {
      title: t('settings.shortcut.group.app'),
      items: [
        {
          title: t('settings.shortcut.quitWithoutCore'),
          action: 'quitWithoutCoreShortcut',
          value: quitWithoutCoreShortcut
        },
        {
          title: t('settings.shortcut.restartApp'),
          action: 'restartAppShortcut',
          value: restartAppShortcut
        }
      ]
    }
  ]

  return (
    <BaseModal isOpen={isOpen} size="lg" maxWidthPx={560} onClose={() => onOpenChange(false)}>
      {(onClose) => (
        <>
          <BaseModalHeader
            title={t('settings.shortcut.title')}
            subtitle={t('settings.shortcut.description')}
            onClose={onClose}
          />
          <ModalBody className={MODAL_SETTING_BODY_CLASSNAME}>
            {groups.map((group) => (
              <ModalSettingSection key={group.title} title={group.title}>
                {group.items.map((item) => (
                  <div
                    key={item.action}
                    className="flex items-center justify-between gap-3 px-3.5 py-2"
                  >
                    <span className="min-w-0 truncate text-sm font-medium text-foreground/90">
                      {item.title}
                    </span>
                    <div className="shrink-0">
                      <ShortcutRecorder
                        value={item.value}
                        action={item.action}
                        label={item.title}
                        patchAppConfig={patchAppConfig}
                      />
                    </div>
                  </div>
                ))}
              </ModalSettingSection>
            ))}
          </ModalBody>
          <SecondaryModalFooter confirmText={t('common.done')} onConfirm={onClose} />
        </>
      )}
    </BaseModal>
  )
}

export default ShortcutConfigModal
