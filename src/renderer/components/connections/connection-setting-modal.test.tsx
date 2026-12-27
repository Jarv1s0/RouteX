// @vitest-environment jsdom
import React from 'react'
import { HeroUIProvider } from '@heroui/react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ConnectionSettingModal from './connection-setting-modal'
import { DEFAULT_COLUMNS } from './columns'

const mocks = vi.hoisted(() => ({
  patchAppConfig: vi.fn().mockResolvedValue(undefined),
  appConfig: {
    collapseSidebar: false,
    siderWidth: 220,
    displayIcon: true,
    displayAppName: true,
    connectionTableColumns: ['process', 'host']
  }
}))

vi.mock('@renderer/i18n', () => ({
  useI18n: () => ({
    t: (key: string, values?: Record<string, string | number>) =>
      values ? `${key}:${JSON.stringify(values)}` : key
  })
}))

vi.mock('@renderer/utils/init', () => ({ platform: 'win32', version: '4.6.0' }))
vi.mock('@renderer/utils/notify', () => ({ notifyError: vi.fn() }))
vi.mock('@renderer/hooks/use-app-config', () => ({
  useAppConfig: () => ({
    appConfig: mocks.appConfig,
    patchAppConfig: mocks.patchAppConfig
  })
}))

function renderModal(): void {
  render(
    <HeroUIProvider>
      <ConnectionSettingModal onClose={vi.fn()} />
    </HeroUIProvider>
  )
}

describe('ConnectionSettingModal', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.patchAppConfig.mockResolvedValue(undefined)
    mocks.appConfig.connectionTableColumns = ['process', 'host']
  })

  afterEach(cleanup)

  it('omits refresh interval input and toggles app display switches', () => {
    renderModal()

    expect(screen.queryByLabelText('connections.refreshInterval')).toBeNull()

    fireEvent.click(screen.getByLabelText('connections.showAppIcon'))
    expect(mocks.patchAppConfig).toHaveBeenCalledWith({ displayIcon: false })

    fireEvent.click(screen.getByLabelText('connections.showAppName'))
    expect(mocks.patchAppConfig).toHaveBeenCalledWith({ displayAppName: false })
  })

  it('toggles column visibility and resets custom table columns to defaults', () => {
    renderModal()

    const ruleColumnButton = screen.getByRole('button', { name: 'connections.column.rule' })
    expect(ruleColumnButton.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(screen.getByText('connections.column.rule'))
    expect(mocks.patchAppConfig).toHaveBeenCalledWith({
      connectionTableColumns: ['process', 'host', 'rule']
    })

    fireEvent.click(screen.getByRole('button', { name: 'common.reset' }))
    expect(mocks.patchAppConfig).toHaveBeenCalledWith({
      connectionTableColumns: DEFAULT_COLUMNS
    })
  })
})
