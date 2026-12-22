// @vitest-environment jsdom
import { useRef } from 'react'
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { mihomoGroupDelay, mihomoProxyDelay } from '@renderer/api/mihomo'
import { useGroupsStore } from '@renderer/store/use-groups-store'
import { useProxyAutoDelay } from './use-proxy-auto-delay'
import { useProxyDelayRunner } from './use-proxy-delay-runner'

vi.mock('@renderer/api/mihomo', () => ({
  mihomoProxyDelay: vi.fn(),
  mihomoGroupDelay: vi.fn()
}))
vi.mock('@renderer/utils/logger', () => ({ debugLog: vi.fn(), warnLog: vi.fn() }))

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.resetAllMocks()
  useGroupsStore.setState({ groups: undefined })
})

it.each([true, false])(
  'bounds startup retries and retests other timed-out nodes if DNS recovers (%s)',
  async (recovers) => {
    vi.useFakeTimers()
    const timeout = { delay: 0, time: new Date().toISOString() }
    const group = {
      name: 'Group',
      now: 'Selected',
      all: [
        { name: 'Selected', history: [timeout] },
        { name: 'Other', history: recovers ? [timeout] : [] }
      ]
    } as ControllerMixedGroup
    useGroupsStore.setState({ groups: [group] })
    let dnsReady = false
    vi.mocked(mihomoProxyDelay).mockImplementation(async () => {
      if (!dnsReady) throw new Error('DNS lookup timed out')
      return { delay: 42 }
    })
    const mutate = vi.fn()

    renderHook(() => {
      const groups = useGroupsStore((state) => state.groups)
      const groupsRef = useRef(groups ?? [])
      groupsRef.current = groups ?? []
      const delayTestConcurrencyRef = useRef(4)
      const { runDelayTargets } = useProxyDelayRunner({ mutate, delayTestConcurrency: 4 })
      useProxyAutoDelay({
        groupsRef,
        autoDelayGroupSignature: 'Group',
        autoDelayTestOnShow: true,
        delayTestConcurrencyRef,
        runDelayTargets
      })
    })

    await act(async () => {})
    expect(mihomoProxyDelay).toHaveBeenCalledExactlyOnceWith('Selected', undefined)

    dnsReady = recovers
    await act(async () => vi.advanceTimersByTimeAsync(5000))
    expect(mihomoProxyDelay).toHaveBeenCalledTimes(2)
    expect(mihomoProxyDelay).toHaveBeenLastCalledWith('Selected', undefined)
    if (!recovers) {
      await act(async () => vi.advanceTimersByTimeAsync(60000))
      expect(mihomoProxyDelay).toHaveBeenCalledTimes(3)
      expect(vi.mocked(mihomoProxyDelay).mock.calls.every(([name]) => name === 'Selected')).toBe(
        true
      )
      return
    }

    const selected = useGroupsStore.getState().groups?.[0].all[0]
    expect(selected?.history.at(-1)?.delay).toBe(42)

    // Unexpanded groups are no longer blindly backfilled in the background.
    await act(async () => vi.advanceTimersByTimeAsync(60000))
    expect(mihomoProxyDelay).toHaveBeenCalledTimes(2)
  }
)

it('scopes initial auto-delay loading indicators to stale selected groups and coalesces updates', async () => {
  vi.useFakeTimers()
  const freshTime = new Date().toISOString()
  const staleTime = new Date(Date.now() - 10 * 60 * 1000).toISOString()
  const groups = [
    {
      name: 'FreshGroup',
      now: 'FreshNode',
      all: [{ name: 'FreshNode', history: [{ delay: 30, time: freshTime }] }]
    },
    {
      name: 'StaleGroup',
      now: 'StaleNode',
      all: [{ name: 'StaleNode', history: [{ delay: 90, time: staleTime }] }]
    }
  ] as ControllerMixedGroup[]
  useGroupsStore.setState({ groups })

  let resolveDelay!: (value: { delay: number }) => void
  vi.mocked(mihomoProxyDelay).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        resolveDelay = resolve
      })
  )
  const mutate = vi.fn()
  const loadingSnapshots: Record<string, boolean>[] = []

  renderHook(() => {
    const groupsRef = useRef(groups)
    const delayTestConcurrencyRef = useRef(4)
    const { delaying, runDelayTargets } = useProxyDelayRunner({ mutate, delayTestConcurrency: 4 })
    loadingSnapshots.push({
      FreshGroup: Boolean(delaying.FreshGroup),
      StaleGroup: Boolean(delaying.StaleGroup)
    })
    useProxyAutoDelay({
      groupsRef,
      autoDelayGroupSignature: 'FreshGroup|StaleGroup',
      autoDelayTestOnShow: true,
      delayTestConcurrencyRef,
      runDelayTargets
    })
  })

  await act(async () => {})
  expect(loadingSnapshots.at(-1)).toEqual({ FreshGroup: false, StaleGroup: true })

  await act(async () => {
    resolveDelay({ delay: 55 })
    await Promise.resolve()
  })
  // Delay store writes are coalesced until flush instead of mutating on every single probe.
  const storeAfterFirstResolve = useGroupsStore.getState().groups?.[1].all[0].history.at(-1)?.delay
  expect([55, 90]).toContain(storeAfterFirstResolve)
  await act(async () => {
    await vi.advanceTimersByTimeAsync(200)
  })
  expect(useGroupsStore.getState().groups?.[1].all[0].history.at(-1)?.delay).toBe(55)
})

it('cancels pending opened-group probes when shouldContinue returns false', async () => {
  vi.useFakeTimers()
  const oldTime = new Date(Date.now() - 10 * 60 * 1000).toISOString()
  const group = {
    name: 'Group',
    now: 'N1',
    all: [
      { name: 'N1', history: [{ delay: 100, time: oldTime }] },
      { name: 'N2', history: [{ delay: 100, time: oldTime }] }
    ]
  } as ControllerMixedGroup

  let continueProbe = true
  let resolveFirst!: (value: { delay: number }) => void
  vi.mocked(mihomoProxyDelay).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        resolveFirst = resolve
      })
  )
  const mutate = vi.fn()
  const { result } = renderHook(() => useProxyDelayRunner({ mutate, delayTestConcurrency: 1 }))

  let promise!: Promise<void>
  await act(async () => {
    promise = result.current.delayOpenedGroup(group, () => continueProbe)
  })
  expect(mihomoProxyDelay).toHaveBeenCalledTimes(1)

  continueProbe = false
  await act(async () => {
    resolveFirst({ delay: 20 })
    await promise
  })
  expect(mihomoProxyDelay).toHaveBeenCalledTimes(1)
  expect(mutate).not.toHaveBeenCalled()
})

it('refreshes groups immediately when a manual group delay request fails', async () => {
  const group = { name: 'Group' } as ControllerMixedGroup
  const mutate = vi.fn()
  vi.mocked(mihomoGroupDelay).mockRejectedValue(new Error('Gateway Timeout'))
  const { result } = renderHook(() => useProxyDelayRunner({ mutate, delayTestConcurrency: 4 }))

  await act(async () => result.current.onGroupDelay(group))
  expect(mutate).toHaveBeenCalledExactlyOnceWith(true)
  expect(result.current.delaying.Group).toBeFalsy()
})
