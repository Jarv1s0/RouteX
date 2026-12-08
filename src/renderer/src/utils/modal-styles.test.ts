import { expect, it, vi } from 'vitest'
import { getMainPaneModalContentStyle } from './modal-styles'

vi.mock('@renderer/utils/init', () => ({ platform: 'win32' }))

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
