// @vitest-environment jsdom
import React from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ProviderTabContent } from './provider-tab-content'
import { getRuntimeConfig, mihomoUpdateProxyProviders } from '@renderer/api/mihomo'

const mocks = vi.hoisted(() => ({
  profileConfig: { current: 'c1' },
  providers: {
    providers: {
      Airport: { name: 'Airport', vehicleType: 'HTTP' }
    }
  } as { providers: Record<string, { name: string; vehicleType: string }> },
  mutate: vi.fn()
}))

vi.mock('swr', () => ({
  default: () => ({
    data: mocks.providers,
    error: undefined,
    isLoading: false,
    mutate: mocks.mutate
  })
}))

vi.mock('@renderer/hooks/use-profile-config', () => ({
  useProfileConfig: () => ({ profileConfig: mocks.profileConfig })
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

  it('caps proxy provider batch updates to 4 concurrent requests and batches mutate', async () => {
    const originalProviders = mocks.providers
    mocks.providers = {
      providers: {
        p1: { name: 'p1', vehicleType: 'HTTP' },
        p2: { name: 'p2', vehicleType: 'HTTP' },
        p3: { name: 'p3', vehicleType: 'HTTP' },
        p4: { name: 'p4', vehicleType: 'HTTP' },
        p5: { name: 'p5', vehicleType: 'HTTP' },
        p6: { name: 'p6', vehicleType: 'HTTP' }
      }
    }

    let inFlight = 0
    let maxInFlight = 0
    const resolvers: Array<() => void> = []
    vi.mocked(mihomoUpdateProxyProviders).mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          inFlight += 1
          maxInFlight = Math.max(maxInFlight, inFlight)
          resolvers.push(() => {
            inFlight -= 1
            resolve()
          })
        })
    )

    const toolbar = document.createElement('div')
    document.body.appendChild(toolbar)
    try {
      render(<ProviderTabContent toolbarContainer={toolbar} />)
      mocks.mutate.mockClear()

      fireEvent.click(screen.getByRole('button', { name: 'page.profiles.updateAllProviders' }))

      await waitFor(() => expect(resolvers).toHaveLength(4))
      expect(maxInFlight).toBe(4)
      expect(mocks.mutate).not.toHaveBeenCalled()

      resolvers.splice(0, 2).forEach((resolve) => resolve())
      await waitFor(() => expect(mihomoUpdateProxyProviders).toHaveBeenCalledTimes(6))
      expect(maxInFlight).toBe(4)
      expect(mocks.mutate).not.toHaveBeenCalled()

      while (resolvers.length > 0) {
        resolvers.shift()!()
      }
      await waitFor(() => expect(mocks.mutate).toHaveBeenCalledTimes(1))
    } finally {
      toolbar.remove()
      mocks.providers = originalProviders
      vi.mocked(mihomoUpdateProxyProviders).mockReset()
    }
  })
})
