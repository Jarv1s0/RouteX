import { expect, it, vi } from 'vitest'
import { modal } from '@heroui/theme'
import { createSecondaryModalClassNames, getMainPaneModalContentStyle } from './modal-styles'

vi.mock('@renderer/utils/init', () => ({ platform: 'win32' }))

it.each([undefined, 'z-[10000]', 'z-[10001]'])(
  'keeps the backdrop and content in the same layer for %s',
  (wrapper) => {
    const classNames = createSecondaryModalClassNames({ wrapper })
    const slots = modal()
    const layer = wrapper ?? 'z-[9999]'

    expect(slots.wrapper({ class: classNames?.wrapper }).split(' ')).toContain(layer)
    expect(slots.backdrop({ class: classNames?.backdrop }).split(' ')).toContain(layer)
    expect(slots.backdrop({ class: classNames?.backdrop }).split(' ')).not.toContain('z-50')
  }
)

it('caps the sidebar offset at the default width for previously widened sidebars', () => {
  const style = getMainPaneModalContentStyle({ siderWidth: 400, maxWidthPx: 900 })
  expect(style.marginLeft).toBe('220px')
  expect(style.width).toBe('min(900px, calc(100vw - 220px - 64px))')
})

it('keeps modal positioning aligned with the collapsed sidebar', () => {
  const style = getMainPaneModalContentStyle({ siderWidth: 400, collapseSidebar: true })
  expect(style.marginLeft).toBe('60px')
  expect(style.width).toBe('calc(100vw - 60px - 64px)')
})

it('omits sidebar offset from backdrop when fullViewport is enabled', () => {
  const slots = modal()
  const defaultBackdrop = slots.backdrop({ class: createSecondaryModalClassNames()?.backdrop })
  const fullBackdrop = slots.backdrop({
    class: createSecondaryModalClassNames({}, { fullViewport: true })?.backdrop
  })

  expect(defaultBackdrop.split(' ')).toContain('!left-[var(--sider-width,0px)]')
  expect(fullBackdrop.split(' ')).not.toContain('!left-[var(--sider-width,0px)]')
})
