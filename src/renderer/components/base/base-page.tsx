import { Button, cn } from '@heroui/react'
import { platform } from '@renderer/utils/init'
import { closeMainWindow, windowMax, windowMin } from '@renderer/api/window'
import React, { forwardRef, useImperativeHandle, useRef } from 'react'
import { Minus, Square, X } from 'lucide-react'
import { useI18n } from '@renderer/i18n'
import { CARD_STYLES } from '@renderer/utils/card-styles'
import OutboundModeSwitcher from '@renderer/components/sider/outbound-mode-switcher'
import SysproxySwitcher from '@renderer/components/sider/sysproxy-switcher'
import TunSwitcher from '@renderer/components/sider/tun-switcher'

interface Props {
  title?: React.ReactNode
  header?: React.ReactNode
  footer?: React.ReactNode
  children?: React.ReactNode
  contentClassName?: string
  className?: string
  headerClassName?: string
}

export const FLOATING_ACTION_BUTTON_CLASS =
  'app-nodrag h-8 min-w-[72px] rounded-lg px-3 text-sm font-medium shadow-sm shadow-primary/25'

const BasePage = forwardRef<HTMLDivElement, Props>((props, ref) => {
  const { t } = useI18n()

  const contentRef = useRef<HTMLDivElement>(null)
  useImperativeHandle(ref, () => {
    return contentRef.current as HTMLDivElement
  })

  return (
    <div ref={contentRef} className={cn('w-full h-full flex flex-col', props.className)}>
      <div
        className={`sticky top-0 z-40 shrink-0 w-full border-b border-black/[0.05] dark:border-white/[0.06] ${props.headerClassName || 'bg-background/75 dark:bg-[#12151B]/82 backdrop-blur-md'}`}
      >
        <div className="app-drag p-2 flex items-center justify-between h-12">
          <div className="title h-full flex items-center select-none">
            <div className="w-1 h-4 bg-primary rounded-full mr-3 shadow-[0_0_10px_hsl(var(--heroui-primary)/0.4)]" />
            <div className="flex items-center text-lg font-bold tracking-tight text-foreground">
              {props.title}
            </div>
          </div>
          <div className="header flex gap-0 h-full items-center">
            {props.header}
            <div className="flex items-center gap-1.5 mr-2 ml-1.5 h-full app-nodrag">
              <div className="flex items-center gap-2 mr-1">
                <div
                  className={`${CARD_STYLES.TOPBAR_CAPSULE_GROUP} gap-1 overflow-visible px-[3px]`}
                >
                  <SysproxySwitcher />
                  <div
                    className="mx-0.5 h-3.5 w-px shrink-0 bg-black/[0.08] dark:bg-white/[0.10]"
                    aria-hidden="true"
                  />
                  <TunSwitcher />
                </div>
                <OutboundModeSwitcher />
              </div>

              {platform !== 'darwin' && (
                <>
                  <div className="w-px h-4 bg-default-200/50 dark:bg-white/[0.08] mx-1" />
                  <Button
                    size="sm"
                    className="min-w-8 w-8 h-8 rounded-lg text-foreground hover:bg-default-200/75 dark:hover:bg-white/[0.08] active:scale-90 transition-all"
                    isIconOnly
                    aria-label={t('basePage.minimize')}
                    title={t('basePage.minimize')}
                    variant="light"
                    onPress={() => windowMin()}
                  >
                    <Minus className="w-4 h-4 text-foreground" />
                  </Button>
                  <Button
                    size="sm"
                    className="min-w-8 w-8 h-8 rounded-lg text-foreground hover:bg-default-200/75 dark:hover:bg-white/[0.08] active:scale-90 transition-all"
                    isIconOnly
                    aria-label={t('basePage.maximize')}
                    title={t('basePage.maximize')}
                    variant="light"
                    onPress={() => windowMax()}
                  >
                    <Square className="w-3.5 h-3.5 text-foreground" />
                  </Button>
                  <Button
                    size="sm"
                    className="min-w-8 w-8 h-8 rounded-lg text-foreground hover:!bg-danger hover:!text-danger-foreground active:scale-90 transition-all"
                    isIconOnly
                    aria-label={t('basePage.close')}
                    title={t('basePage.close')}
                    variant="light"
                    onPress={() => closeMainWindow()}
                  >
                    <X className="w-4 h-4" />
                  </Button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
      <div className={cn('content flex-1 min-h-0 overflow-y-auto relative', props.contentClassName)}>
        {props.children}
        {props.footer && (
          <div className="sticky bottom-0 z-30 flex justify-end px-3 pb-3 pointer-events-none">
            <div className="pointer-events-auto flex items-center gap-2 app-nodrag">
              {props.footer}
            </div>
          </div>
        )}
      </div>
    </div>
  )
})

BasePage.displayName = 'BasePage'
export default BasePage
