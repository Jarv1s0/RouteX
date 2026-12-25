// @vitest-environment jsdom
import React from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ProviderTabContent } from './provider-tab-content'
import { getRuntimeConfig } from '@renderer/api/mihomo'

vi.mock('swr', () => ({
  default: () => ({
    data: {
      providers: {
        Airport: { name: 'Airport', vehicleType: 'HTTP' }
      }
    },
    error: undefined,
    isLoading: false,
    mutate: vi.fn()
  })
}))

vi.mock('@renderer/hooks/use-profile-config', () => ({
  useProfileConfig: () => ({ profileConfig: { current: 'c1' } })
}))

vi.mock('@renderer/api/mihomo', () => ({
  getRuntimeConfig: vi.fn().mockResolvedValue({
    'proxy-providers': {
      Airport: { path: 'proxies/airport.yaml' }
    }
  }),
  mihomoProxyProviders: vi.fn(),
  mihomoUpdateProxyProviders: vi.fn()
}))

vi.mock('@renderer/components/profiles/proxy-provider-item', () => ({
  default: ({ provider, onView }: { provider: { name: string }; onView: () => void }) => (
    <button type="button" onClick={onView}>
      view-{provider.name}
    </button>
  )
}))

vi.mock('@renderer/components/resources/viewer', () => ({
  default: ({ title, path, onClose }: { title: string; path: string; onClose: () => void }) => (
    <div data-testid="provider-viewer">
      <span>{`${title}:${path}`}</span>
      <button type="button" onClick={onClose}>
        close-viewer
      </button>
    </div>
  )
}))

vi.mock('@renderer/i18n', () => ({
  useI18n: () => ({ t: (key: string) => key })
}))

vi.mock('@renderer/utils/notify', () => ({
  notifyError: vi.fn()
}))

describe('ProviderTabContent', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(cleanup)

  it('allows reopening the viewer for the same provider after closing it', async () => {
    render(<ProviderTabContent />)

    fireEvent.click(screen.getByRole('button', { name: 'view-Airport' }))
    await waitFor(() => {
      expect(screen.getByTestId('provider-viewer')).toBeTruthy()
      expect(screen.getByText('Airport:proxies/airport.yaml')).toBeTruthy()
    })

    fireEvent.click(screen.getByRole('button', { name: 'close-viewer' }))
    await waitFor(() => {
      expect(screen.queryByTestId('provider-viewer')).toBeNull()
    })

    fireEvent.click(screen.getByRole('button', { name: 'view-Airport' }))
    await waitFor(() => {
      expect(screen.getByTestId('provider-viewer')).toBeTruthy()
      expect(getRuntimeConfig).toHaveBeenCalledTimes(2)
    })
  })
})
