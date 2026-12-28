import { platform } from '@renderer/utils/init'
import { DEFAULT_SIDER_WIDTH } from '@shared/defaults/app'
import type { ModalProps } from '@heroui/react'
import type { CSSProperties } from 'react'

type ModalClassNames = ModalProps['classNames']

function normalizeSlotClassName(value: unknown): string | undefined {
  if (!value) return undefined
  if (typeof value === 'string') return value
  if (Array.isArray(value)) {
    const parts = value.map(normalizeSlotClassName).filter(Boolean)
    return parts.length > 0 ? parts.join(' ') : undefined
  }
  return undefined
}

function mergeClassNames(...classes: Array<unknown>): string | undefined {
  const merged = classes.map(normalizeSlotClassName).filter(Boolean).join(' ')
  return merged || undefined
}

const MODAL_SURFACE_BASE_CLASSNAME =
  'rt-glass-modal mx-0 sm:mx-0 my-3 sm:my-8 max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-4rem)] rounded-[22px] bg-background/90 dark:bg-[#181C23]/94 backdrop-blur-xl border border-default-300/75 dark:border-white/[0.09] shadow-[0_24px_56px_-12px_rgba(15,23,42,0.22),inset_0_1px_0_rgba(255,255,255,0.75)] dark:shadow-[0_28px_68px_-12px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.075)]'

export const SECONDARY_MODAL_CLOSE_BUTTON_CLASSNAME =
  'top-3.5 right-4 h-7 w-7 min-w-7 rounded-full bg-transparent text-foreground/60 transition-all duration-150 hover:bg-danger/12 hover:text-danger active:scale-95 active:bg-danger/18'

export const SECONDARY_MODAL_ICON_CLOSE_BUTTON_CLASSNAME =
  'app-nodrag h-7 w-7 min-w-7 rounded-full bg-transparent text-foreground/60 transition-all duration-150 hover:bg-danger/12 hover:text-danger active:scale-95 active:bg-danger/18'

export const SECONDARY_MODAL_HEADER_CLASSNAME =
  'flex items-center justify-between gap-3 app-drag px-6 pt-5 pb-3'

interface SecondaryModalClassNameOptions {
  fullViewport?: boolean
}

export function createSecondaryModalClassNames(
  overrides: ModalClassNames = {},
  options: SecondaryModalClassNameOptions = {}
): ModalClassNames {
  const { fullViewport = false } = options
  const overrideWrapper = normalizeSlotClassName(overrides?.wrapper)
  const layerClassName = overrideWrapper?.match(/\bz-\S+/)?.[0] ?? 'z-[9999]'
  return {
    base: mergeClassNames(MODAL_SURFACE_BASE_CLASSNAME, overrides?.base),
    backdrop: mergeClassNames(
      'rt-glass-modal-backdrop',
      fullViewport ? undefined : '!left-[var(--sider-width,0px)]',
      'bg-black/40 dark:bg-black/55 backdrop-blur-[2px]',
      layerClassName,
      overrides?.backdrop
    ),
    wrapper: mergeClassNames(layerClassName, overrideWrapper),
    header: overrides?.header,
    body: overrides?.body,
    footer: overrides?.footer,
    closeButton: mergeClassNames(SECONDARY_MODAL_CLOSE_BUTTON_CLASSNAME, overrides?.closeButton)
  }
}

interface MainPaneModalContentStyleOptions {
  collapseSidebar?: boolean
  siderWidth?: number
  maxWidthPx?: number
  viewportPaddingPx?: number
}

export function getMainPaneModalContentStyle(
  options: MainPaneModalContentStyleOptions = {}
): CSSProperties {
  const {
    collapseSidebar = false,
    siderWidth = DEFAULT_SIDER_WIDTH,
    maxWidthPx,
    viewportPaddingPx = 32
  } = options
  const narrowWidth = platform === 'darwin' ? 70 : 60
  const activeSidebarWidth = collapseSidebar
    ? narrowWidth
    : Math.min(siderWidth, DEFAULT_SIDER_WIDTH)
  const widthExpression = `calc(100vw - ${activeSidebarWidth}px - ${viewportPaddingPx * 2}px)`

  return {
    width: maxWidthPx ? `min(${maxWidthPx}px, ${widthExpression})` : widthExpression,
    maxWidth: 'none',
    marginLeft: `${activeSidebarWidth}px`
  }
}

export const SECONDARY_MODAL_MOTION_PROPS = {
  variants: {
    enter: {
      scale: 1,
      opacity: 1,
      filter: 'blur(0px)',
      transition: { duration: 0.25, ease: [0.32, 0.72, 0, 1] as const }
    },
    exit: {
      scale: 0.96,
      opacity: 0,
      filter: 'blur(4px)',
      transition: { duration: 0.2, ease: 'easeIn' as const }
    }
  }
}
