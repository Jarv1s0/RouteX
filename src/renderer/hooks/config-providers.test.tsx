// @vitest-environment jsdom
import React from 'react'
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getProfileConfig: vi.fn(),
  getOverrideConfig: vi.fn(),
  getControledMihomoConfig: vi.fn(),
  listeners: new Map<string, () => void>()
}))

vi.mock('@renderer/api/profile', () => ({
  getProfileConfig: mocks.getProfileConfig,
  setProfileConfig: vi.fn(),
  addProfileItem: vi.fn(),
  removeProfileItem: vi.fn(),
  updateProfileItem: vi.fn(),
  changeCurrentProfile: vi.fn(),
  setActiveProfiles: vi.fn()
}))
vi.mock('@renderer/api/override', () => ({
  getOverrideConfig: mocks.getOverrideConfig,
  setOverrideConfig: vi.fn(),
  addOverrideItem: vi.fn(),
  removeOverrideItem: vi.fn(),
  updateOverrideItem: vi.fn()
}))
vi.mock('@renderer/api/mihomo', () => ({
  getControledMihomoConfig: mocks.getControledMihomoConfig,
  patchControledMihomoConfig: vi.fn()
}))
vi.mock('@renderer/utils/ipc-channels', () => ({
  ON: {
    profileConfigUpdated: 'profileConfigUpdated',
    overrideConfigUpdated: 'overrideConfigUpdated',
    controledMihomoConfigUpdated: 'controledMihomoConfigUpdated'
  },
  SEND: { updateTrayMenu: 'updateTrayMenu' },
  sendIpc: vi.fn(),
  onIpc: (channel: string, listener: () => void) => {
    mocks.listeners.set(channel, listener)
    return () => mocks.listeners.delete(channel)
  }
}))
vi.mock('@renderer/i18n', () => ({ translate: (key: string) => key }))
vi.mock('@renderer/utils/notify', () => ({ notifyError: vi.fn() }))

import { ProfileConfigProvider } from './use-profile-config'
import { OverrideConfigProvider } from './use-override-config'
import { ControledMihomoConfigProvider } from './use-controled-mihomo-config'
import { useProfileStore } from '@renderer/store/use-profile-store'
import { useOverrideStore } from '@renderer/store/use-override-store'
import { useControledMihomoStore } from '@renderer/store/use-controled-mihomo-store'

const cases = [
  {
    name: 'profile',
    Provider: ProfileConfigProvider,
    fetch: mocks.getProfileConfig,
    channel: 'profileConfigUpdated',
    config: { items: [], actives: [] },
    read: () => useProfileStore.getState().profileConfig
  },
  {
    name: 'override',
    Provider: OverrideConfigProvider,
    fetch: mocks.getOverrideConfig,
    channel: 'overrideConfigUpdated',
    config: { items: [] },
    read: () => useOverrideStore.getState().overrideConfig
  },
  {
    name: 'controlled mihomo',
    Provider: ControledMihomoConfigProvider,
    fetch: mocks.getControledMihomoConfig,
    channel: 'controledMihomoConfigUpdated',
    config: { mode: 'rule' },
    read: () => useControledMihomoStore.getState().controledMihomoConfig
  }
]

beforeEach(() => {
  vi.useFakeTimers()
  vi.resetAllMocks()
  mocks.listeners.clear()
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  useProfileStore.setState({ profileConfig: undefined })
  useOverrideStore.setState({ overrideConfig: undefined })
  useControledMihomoStore.setState({ controledMihomoConfig: undefined })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe.each(cases)(
  '$name configuration subscription',
  ({ Provider, fetch, channel, config, read }) => {
    it('recovers from a failed initial fetch without an update event', async () => {
      fetch.mockRejectedValueOnce(new Error('temporary read failure')).mockResolvedValue(config)
      await act(async () => {
        render(<Provider>content</Provider>)
      })
      expect(read()).toBeUndefined()

      await act(async () => {
        await vi.runAllTimersAsync()
      })
      expect(read()).toEqual(config)
      expect(fetch).toHaveBeenCalledTimes(2)
      expect(vi.getTimerCount()).toBe(0)
    })

    it('bounds retries when the backend remains unavailable', async () => {
      fetch.mockRejectedValue(new Error('unavailable'))
      await act(async () => {
        render(<Provider>content</Provider>)
        await vi.runAllTimersAsync()
      })
      await act(async () => {
        await vi.runAllTimersAsync()
      })
      expect(fetch.mock.calls.length).toBeGreaterThan(1)
      expect(fetch.mock.calls.length).toBeLessThanOrEqual(6)
      expect(vi.getTimerCount()).toBe(0)
    })

    it('cancels a pending retry when an update event succeeds', async () => {
      fetch.mockRejectedValueOnce(new Error('temporary read failure')).mockResolvedValue(config)
      await act(async () => {
        render(<Provider>content</Provider>)
      })
      await act(async () => {
        mocks.listeners.get(channel)!()
      })
      await act(async () => {
        await vi.runAllTimersAsync()
      })
      expect(read()).toEqual(config)
      expect(fetch).toHaveBeenCalledTimes(2)
    })

    it('cancels retry and event subscriptions when unmounted', async () => {
      fetch.mockRejectedValue(new Error('unavailable'))
      const view = render(<Provider>content</Provider>)
      await act(async () => {})
      view.unmount()
      await act(async () => {
        await vi.runAllTimersAsync()
      })
      expect(fetch).toHaveBeenCalledTimes(1)
      expect(mocks.listeners.has(channel)).toBe(false)
      expect(vi.getTimerCount()).toBe(0)
    })

    it('ignores an older failed request after a newer update succeeds', async () => {
      let rejectInitial!: (error: Error) => void
      fetch
        .mockImplementationOnce(
          () =>
            new Promise((_resolve, reject) => {
              rejectInitial = reject
            })
        )
        .mockResolvedValue(config)
      await act(async () => {
        render(<Provider>content</Provider>)
      })
      await act(async () => {
        mocks.listeners.get(channel)!()
      })
      await act(async () => {
        rejectInitial(new Error('older read failed'))
      })
      await act(async () => {
        await vi.runAllTimersAsync()
      })
      expect(read()).toEqual(config)
      expect(fetch).toHaveBeenCalledTimes(2)
      expect(vi.getTimerCount()).toBe(0)
    })

    it('does not schedule a retry if an in-flight request fails after unmount', async () => {
      let rejectInitial!: (error: Error) => void
      fetch.mockImplementationOnce(
        () =>
          new Promise((_resolve, reject) => {
            rejectInitial = reject
          })
      )
      const view = render(<Provider>content</Provider>)
      view.unmount()
      await act(async () => {
        rejectInitial(new Error('late failure'))
      })
      expect(fetch).toHaveBeenCalledTimes(1)
      expect(vi.getTimerCount()).toBe(0)
    })
  }
)

it('refreshes cached overrides after changes made while the page is unmounted', async () => {
  mocks.getOverrideConfig.mockResolvedValueOnce({ items: [{ id: 'existing' }] })
  let view = render(<OverrideConfigProvider>content</OverrideConfigProvider>)
  await act(async () => {})
  expect(useOverrideStore.getState().overrideConfig?.items).toEqual([{ id: 'existing' }])
  view.unmount()
  expect(mocks.listeners.has('overrideConfigUpdated')).toBe(false)

  const updated = { items: [{ id: 'existing' }, { id: 'imported-off-page' }] }
  mocks.getOverrideConfig.mockResolvedValueOnce(updated)
  await act(async () => {
    view = render(<OverrideConfigProvider>content</OverrideConfigProvider>)
  })
  expect(mocks.getOverrideConfig).toHaveBeenCalledTimes(2)
  expect(useOverrideStore.getState().overrideConfig).toEqual(updated)
  view.unmount()
})
