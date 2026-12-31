import React, {
  createContext,
  useCallback,
  use,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
  type ReactElement,
  type ReactNode
} from 'react'
import { createPortal } from 'react-dom'
import { CARD_STYLES } from '@renderer/utils/card-styles'

const VIEWPORT_PADDING = 8

interface ContextMenuContextValue {
  close: () => void
  focusMenu: () => void
}

const ContextMenuContext = createContext<ContextMenuContextValue | null>(null)

interface MenuPosition {
  x: number
  y: number
}

interface Props {
  children: ReactElement<{ onContextMenu?: React.MouseEventHandler<HTMLElement> }>
  items: ReactNode
  onOpenChange?: (open: boolean) => void
}

function getEnabledMenuItems(container: HTMLElement | null): HTMLElement[] {
  if (!container) return []
  return Array.from(
    container.querySelectorAll<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])')
  )
}

export function CustomContextMenu({ children, items, onOpenChange }: Props): ReactNode {
  const [open, setOpen] = useState(false)
  const [anchor, setAnchor] = useState<MenuPosition>({ x: 0, y: 0 })
  const [coords, setCoords] = useState<MenuPosition>({ x: 0, y: 0 })
  const [portalContainer, setPortalContainer] = useState<HTMLElement | null>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const onOpenChangeRef = useRef(onOpenChange)
  onOpenChangeRef.current = onOpenChange

  const close = useCallback((): void => {
    setOpen((prev) => {
      if (!prev) return false
      onOpenChangeRef.current?.(false)
      return false
    })
  }, [])

  const focusMenu = useCallback((): void => {
    contentRef.current?.focus({ preventScroll: true })
  }, [])

  useLayoutEffect(() => {
    if (!open) return
    const menu = contentRef.current
    if (!menu) return

    const rect = menu.getBoundingClientRect()
    const viewportWidth = window.innerWidth
    const viewportHeight = window.innerHeight
    const maxX = Math.max(VIEWPORT_PADDING, viewportWidth - rect.width - VIEWPORT_PADDING)
    const maxY = Math.max(VIEWPORT_PADDING, viewportHeight - rect.height - VIEWPORT_PADDING)
    const nextX = Math.min(Math.max(anchor.x, VIEWPORT_PADDING), maxX)
    const nextY = Math.min(Math.max(anchor.y, VIEWPORT_PADDING), maxY)
    setCoords({ x: nextX, y: nextY })
    menu.focus({ preventScroll: true })
  }, [anchor, open])

  useEffect(() => {
    if (!open) return

    const closeOnOutsidePointer = (event: MouseEvent): void => {
      if (event.target instanceof Node && contentRef.current?.contains(event.target)) return
      close()
    }
    const closeOnScroll = (event: Event): void => {
      if (event.target instanceof Node && contentRef.current?.contains(event.target)) return
      close()
    }
    const closeOnEscape = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        close()
      }
    }

    window.addEventListener('mousedown', closeOnOutsidePointer, true)
    window.addEventListener('scroll', closeOnScroll, true)
    window.addEventListener('resize', close)
    window.addEventListener('blur', close)
    window.addEventListener('keydown', closeOnEscape)
    return () => {
      window.removeEventListener('mousedown', closeOnOutsidePointer, true)
      window.removeEventListener('scroll', closeOnScroll, true)
      window.removeEventListener('resize', close)
      window.removeEventListener('blur', close)
      window.removeEventListener('keydown', closeOnEscape)
    }
  }, [close, open])

  const handleContextMenu: React.MouseEventHandler<HTMLElement> = (event) => {
    children.props.onContextMenu?.(event)
    if (event.defaultPrevented) return

    event.preventDefault()
    const target = event.currentTarget
    const dialog = target instanceof HTMLElement ? target.closest<HTMLElement>('[role="dialog"]') : null
    setPortalContainer(dialog)
    const point = { x: event.clientX, y: event.clientY }
    setAnchor(point)
    setCoords(point)
    setOpen(true)
    onOpenChangeRef.current?.(true)
  }

  const handleMenuKeyDown: React.KeyboardEventHandler<HTMLDivElement> = (event) => {
    if (event.key === 'Escape' || event.key === 'Tab') {
      event.preventDefault()
      event.stopPropagation()
      close()
      return
    }

    const enabledItems = getEnabledMenuItems(contentRef.current)
    if (enabledItems.length === 0) return

    const activeIndex = enabledItems.indexOf(document.activeElement as HTMLElement)
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      const nextIndex = activeIndex < 0 ? 0 : (activeIndex + 1) % enabledItems.length
      enabledItems[nextIndex].focus({ preventScroll: true })
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      const nextIndex =
        activeIndex <= 0 ? enabledItems.length - 1 : (activeIndex - 1) % enabledItems.length
      enabledItems[nextIndex].focus({ preventScroll: true })
    } else if (event.key === 'Home') {
      event.preventDefault()
      enabledItems[0].focus({ preventScroll: true })
    } else if (event.key === 'End') {
      event.preventDefault()
      enabledItems[enabledItems.length - 1].focus({ preventScroll: true })
    }
  }

  // The single trigger keeps its own ref and handlers while receiving the menu handler.
  // eslint-disable-next-line @eslint-react/no-clone-element
  const trigger = React.cloneElement(children, {
    onContextMenu: handleContextMenu
  })

  const portalTarget = portalContainer ?? (typeof document !== 'undefined' ? document.body : null)

  return (
    <>
      {trigger}
      {open &&
        portalTarget &&
        createPortal(
          <ContextMenuContext value={{ close, focusMenu }}>
            <div
              ref={contentRef}
              role="menu"
              tabIndex={-1}
              onKeyDown={handleMenuKeyDown}
              onContextMenu={(event) => event.preventDefault()}
              style={{
                position: 'fixed',
                left: `${coords.x}px`,
                top: `${coords.y}px`,
                maxHeight: `calc(100vh - ${VIEWPORT_PADDING * 2}px)`
              }}
              className={`z-[9999] min-w-[116px] overflow-y-auto rounded-xl p-1 animate-pop-in outline-none ${CARD_STYLES.GLASS_CONTEXT_MENU}`}
            >
              {items}
            </div>
          </ContextMenuContext>,
          portalTarget
        )}
    </>
  )
}

interface ContextMenuItemProps extends Omit<ComponentPropsWithoutRef<'div'>, 'onSelect'> {
  disabled?: boolean
  onSelect?: (event: React.SyntheticEvent) => void
}

export function ContextMenuItem({
  className = '',
  disabled = false,
  onSelect,
  onClick,
  onKeyDown,
  onMouseEnter,
  onMouseLeave,
  ...props
}: ContextMenuItemProps): ReactNode {
  const menuContext = use(ContextMenuContext)

  const activate = (event: React.SyntheticEvent): void => {
    if (disabled) return
    onSelect?.(event)
    menuContext?.close()
  }

  return (
    <div
      role="menuitem"
      tabIndex={-1}
      aria-disabled={disabled || undefined}
      data-disabled={disabled ? '' : undefined}
      onClick={(event) => {
        onClick?.(event)
        if (!event.defaultPrevented) {
          activate(event)
        }
      }}
      onKeyDown={(event) => {
        onKeyDown?.(event)
        if (event.defaultPrevented || disabled) return
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          activate(event)
        }
      }}
      onMouseEnter={(event) => {
        onMouseEnter?.(event)
        if (!disabled) {
          event.currentTarget.focus({ preventScroll: true })
        }
      }}
      onMouseLeave={(event) => {
        onMouseLeave?.(event)
        if (!disabled && document.activeElement === event.currentTarget) {
          menuContext?.focusMenu()
        }
      }}
      className={`flex h-8 min-w-0 cursor-pointer select-none items-center gap-2 whitespace-nowrap rounded-lg px-2.5 text-[13px] font-medium leading-none text-foreground/90 outline-none transition-[background-color,color,transform] duration-100 hover:bg-default-100/90 focus:bg-default-100/90 active:scale-[0.99] dark:hover:bg-white/[0.08] dark:focus:bg-white/[0.08] data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50 [&_svg]:shrink-0 ${className}`}
      {...props}
    />
  )
}
