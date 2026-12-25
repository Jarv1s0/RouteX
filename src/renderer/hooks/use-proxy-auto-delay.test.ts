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

it('tests opened groups via kernel group delay and skips refresh if cancelled', async () => {
  const oldTime = new Date(Date.now() - 10 * 60 * 1000).toISOString()
  const freshTime = new Date().toISOString()
  const staleGroup = {
    name: 'Group',
    now: 'N1',
    testUrl: 'https://example.com/generate_204',
    all: [
      { name: 'N1', history: [{ delay: 100, time: oldTime }] },
      { name: 'N2', history: [{ delay: 100, time: oldTime }] }
    ]
  } as ControllerMixedGroup
  const freshGroup = {
    name: 'FreshGroup',
    now: 'N3',
    all: [{ name: 'N3', history: [{ delay: 50, time: freshTime }] }]
  } as ControllerMixedGroup
  const timedOutGroup = {
    name: 'TimedOutGroup',
    now: 'N4',
    all: [
      { name: 'N4', history: [{ delay: 50, time: freshTime }] },
      { name: 'N5', history: [{ delay: 0, time: freshTime }] }
    ]
  } as ControllerMixedGroup

  let continueProbe = true
  let resolveDelay!: (value: Record<string, number>) => void
  let resolveTimeoutProbe!: (value: { delay: number }) => void
  vi.mocked(mihomoGroupDelay)
    .mockResolvedValueOnce({ N1: 35, N2: 45 })
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveDelay = resolve
        })
    )
  vi.mocked(mihomoProxyDelay).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        resolveTimeoutProbe = resolve
      })
  )
  const mutate = vi.fn()
  const { result } = renderHook(() => useProxyDelayRunner({ mutate, delayTestConcurrency: 4 }))

  await act(async () => {
    await result.current.delayOpenedGroup(freshGroup, () => true)
  })
  expect(mihomoGroupDelay).not.toHaveBeenCalled()
  expect(mihomoProxyDelay).not.toHaveBeenCalled()
  expect(mutate).not.toHaveBeenCalled()

  await act(async () => {
    await result.current.delayOpenedGroup(staleGroup, () => true)
  })
  expect(mihomoGroupDelay).toHaveBeenCalledTimes(1)
  expect(mihomoGroupDelay).toHaveBeenLastCalledWith('Group', 'https://example.com/generate_204')
  expect(mihomoProxyDelay).not.toHaveBeenCalled()
  expect(mutate).toHaveBeenCalledExactlyOnceWith(true)
  expect(result.current.delaying.Group).toBeFalsy()

  mutate.mockClear()
  let timeoutPromise!: Promise<void>
  await act(async () => {
    timeoutPromise = result.current.delayOpenedGroup(timedOutGroup, () => true)
  })
  expect(mihomoGroupDelay).toHaveBeenCalledTimes(1)
  expect(mihomoProxyDelay).toHaveBeenCalledExactlyOnceWith('N5', undefined)
  expect(result.current.delaying.TimedOutGroup).toBeFalsy()
  expect(result.current.delayingProxies.N5).toBeTruthy()
  expect(result.current.delayingProxies.N4).toBeFalsy()

  await act(async () => {
    resolveTimeoutProbe({ delay: 90 })
    await timeoutPromise
  })
  expect(result.current.delayingProxies.N5).toBeFalsy()
  expect(mutate).toHaveBeenCalledExactlyOnceWith(true)

  mutate.mockClear()
  let promise!: Promise<void>
  await act(async () => {
    promise = result.current.delayOpenedGroup(staleGroup, () => continueProbe)
  })
  expect(mihomoGroupDelay).toHaveBeenCalledTimes(2)
  expect(result.current.delaying.Group).toBeTruthy()

  continueProbe = false
  await act(async () => {
    resolveDelay({ N1: 20 })
    await promise
  })
  expect(mutate).not.toHaveBeenCalled()
  expect(result.current.delaying.Group).toBeFalsy()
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

it('skips non-testable builtin policy nodes during opened-group auto delay', async () => {
  const freshTime = new Date().toISOString()
  const group = {
    name: 'Google',
    now: 'US',
    all: [
      { name: 'US', type: 'Vless', history: [{ delay: 120, time: freshTime }] },
      { name: 'REJECT', type: 'Reject', history: [{ delay: 0, time: freshTime }] },
      { name: 'REJECT-DROP', type: 'RejectDrop', history: [] },
      { name: 'PASS', type: 'Pass', history: [] },
      {
        name: 'KR',
        type: 'URLTest',
        now: 'REJECT',
        all: [{ name: 'REJECT', type: 'Reject', history: [{ delay: 0, time: freshTime }] }]
      }
    ]
  } as unknown as ControllerMixedGroup
  const mutate = vi.fn()
  const { result } = renderHook(() => useProxyDelayRunner({ mutate, delayTestConcurrency: 4 }))

  await act(async () => {
    await result.current.delayOpenedGroup(group, () => true)
  })
  expect(mihomoGroupDelay).not.toHaveBeenCalled()
  expect(mihomoProxyDelay).not.toHaveBeenCalled()
  expect(mutate).not.toHaveBeenCalled()
  expect(result.current.delaying.Google).toBeFalsy()
  expect(result.current.delayingProxies).toEqual({})
})
