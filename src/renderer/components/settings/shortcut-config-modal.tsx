import { notifyError } from '@renderer/utils/notify'
import React, { useState, useEffect, KeyboardEvent } from 'react'
import { ModalBody, Button, Input } from '@heroui/react'
import BaseModal, { BaseModalHeader } from '@renderer/components/base/base-modal'
import SecondaryModalFooter from '@renderer/components/base/secondary-modal-footer'
import { useAppConfig } from '@renderer/hooks/use-app-config'
import { SEND, sendIpc } from '@renderer/utils/ipc-channels'
import { platform } from '@renderer/utils/init'
import { registerShortcut } from '@renderer/api/app'
import { Check, Keyboard, RotateCcw } from 'lucide-react'
import { useI18n } from '@renderer/i18n'
import { CARD_STYLES } from '@renderer/utils/card-styles'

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

const ShortcutInput: React.FC<{
  value: string
  action: string
  label: string
  patchAppConfig: (value: Partial<AppConfig>) => Promise<void>
}> = (props) => {
  const { t } = useI18n()
  const { value, action, label, patchAppConfig } = props
  const [inputValue, setInputValue] = useState(value)
  const [isFocused, setIsFocused] = useState(false)

  useEffect(() => {
    setInputValue(value)
  }, [value])

  const parseShortcut = (event: KeyboardEvent, setKey: (v: string) => void): void => {
    event.preventDefault()
    let code = event.code
    const key = event.key
    if (code === 'Backspace') {
      setKey('')
    } else {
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

      setKey([...modifiers, code].filter(Boolean).join('+'))
    }
  }

  const handleSave = async () => {
    try {
      if (await registerShortcut(value, inputValue, action)) {
        await patchAppConfig({ [action]: inputValue })
        sendIpc(SEND.updateTrayMenu)
      }
    } catch (error) {
      notifyError(error)
    }
  }

  return (
    <div className="relative w-full group">
      <Input
        aria-label={label}
        placeholder={t('settings.shortcut.unset')}
        onKeyDown={(e) => parseShortcut(e, setInputValue)}
        onFocus={() => setIsFocused(true)}
        onBlur={() => setIsFocused(false)}
        size="sm"
        value={inputValue}
        endContent={
          <div className="flex items-center gap-1">
            {inputValue !== value && (
              <Button
                isIconOnly
                size="sm"
                variant="flat"
                color="success"
                aria-label={t('common.save')}
                title={t('common.save')}
                className="h-6 w-6 min-w-6"
                onPress={handleSave}
              >
                <Check className="w-3.5 h-3.5" />
              </Button>
            )}
            {inputValue && (
              <Button
                isIconOnly
                size="sm"
                variant="light"
                aria-label={t('common.reset')}
                title={t('common.reset')}
                className="h-6 w-6 min-w-6 text-foreground/60 hover:text-danger"
                onPress={() => setInputValue('')}
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </Button>
            )}
          </div>
        }
        classNames={{
          input: 'font-mono font-bold text-primary tracking-wide text-right pr-2 bg-transparent',
          inputWrapper: CARD_STYLES.SETTING_INPUT.inputWrapper,
          innerWrapper: 'bg-transparent'
        }}
        startContent={
          <Keyboard
            className={`text-xl transition-colors ${isFocused ? 'text-primary' : 'text-foreground/50'}`}
          />
        }
      />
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

  const items = [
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
    },
    { title: t('settings.shortcut.ruleMode'), action: 'ruleModeShortcut', value: ruleModeShortcut },
    {
      title: t('settings.shortcut.globalMode'),
      action: 'globalModeShortcut',
      value: globalModeShortcut
    },
    {
      title: t('settings.shortcut.directMode'),
      action: 'directModeShortcut',
      value: directModeShortcut
    },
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

  return (
    <BaseModal isOpen={isOpen} size="4xl" maxWidthPx={900} onClose={() => onOpenChange(false)}>
      {(onClose) => (
        <>
          <BaseModalHeader
            title={t('settings.shortcut.title')}
            subtitle={t('settings.shortcut.description')}
            onClose={onClose}
          />
          <ModalBody className="py-2 px-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {items.map((item) => (
                <div
                  key={item.action}
                  className={`group flex items-center justify-between gap-3 px-3 py-2.5 ${CARD_STYLES.MODAL_OPTION_CARD}`}
                >
                  <span className="min-w-0 flex-1 text-sm font-medium text-foreground/90 group-hover:text-foreground transition-colors">
                    {item.title}
                  </span>
                  <div className="w-44 sm:w-52 shrink-0">
                    <ShortcutInput
                      value={item.value}
                      action={item.action}
                      label={item.title}
                      patchAppConfig={patchAppConfig}
                    />
                  </div>
                </div>
              ))}
            </div>
          </ModalBody>
          <SecondaryModalFooter confirmText={t('common.done')} onConfirm={onClose} />
        </>
      )}
    </BaseModal>
  )
}

export default ShortcutConfigModal
