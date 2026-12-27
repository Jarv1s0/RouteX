// @vitest-environment jsdom
import React from 'react'
import { HeroUIProvider } from '@heroui/react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ProxySettingModal from './proxy-setting-modal'

vi.stubGlobal(
  'ResizeObserver',
  class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
)

const mocks = vi.hoisted(() => ({
  patchAppConfig: vi.fn().mockResolvedValue(undefined),
  appConfig: {
    collapseSidebar: false,
    siderWidth: 220,
    proxyCols: 'auto' as const,
    proxyDisplayOrder: 'default' as const,
    autoCloseConnection: true,
    autoDelayTestOnShow: true,
    delayTestUrl: 'https://www.apple.com/library/test/success.html'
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
vi.mock('./proxy-chain-modal', () => ({ default: () => null }))

function renderModal(): void {
  render(
    <HeroUIProvider>
      <ProxySettingModal onClose={vi.fn()} />
    </HeroUIProvider>
  )
}

describe('ProxySettingModal', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.patchAppConfig.mockResolvedValue(undefined)
  })

  afterEach(cleanup)

  it('renders streamlined view and behavior sections without redundant delay tuning fields', () => {
    renderModal()

    expect(screen.getByText('proxies.section.view')).toBeTruthy()
    expect(screen.getByText('proxies.section.behavior')).toBeTruthy()
    expect(screen.queryByText('proxies.section.delayTest')).toBeNull()
    expect(screen.queryByLabelText('proxies.delayTestConcurrency')).toBeNull()
    expect(screen.queryByLabelText('proxies.delayTestTimeout')).toBeNull()
    expect(screen.queryByLabelText('proxies.delayExcellent')).toBeNull()
    expect(screen.queryByLabelText('proxies.delayGood')).toBeNull()
    expect(screen.queryByText('proxies.groupOrder')).toBeNull()

    const urlInput = screen.getByLabelText('proxies.delayTestUrl') as HTMLInputElement
    expect(urlInput.value).toBe('https://www.apple.com/library/test/success.html')

    fireEvent.change(urlInput, { target: { value: 'https://www.gstatic.com/generate_204' } })
    fireEvent.blur(urlInput)
    expect(mocks.patchAppConfig).toHaveBeenCalledWith({
      delayTestUrl: 'https://www.gstatic.com/generate_204'
    })
  })

  it('resets delay test URL cleanly', () => {
    renderModal()

    fireEvent.click(screen.getByRole('button', { name: 'proxies.resetToDefault' }))
    expect(mocks.patchAppConfig).toHaveBeenCalledWith({ delayTestUrl: '' })
  })
})
