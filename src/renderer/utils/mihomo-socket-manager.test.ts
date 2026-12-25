import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { MihomoSocketManager } from './mihomo-socket-manager'

const mocks = vi.hoisted(() => ({
  listeners: new Map<string, (...args: unknown[]) => void>(),
  invoke: vi.fn(),
  emit: vi.fn()
}))
vi.mock('@renderer/api/desktop', () => ({
  desktop: {
    on: (channel: string, listener: (...args: unknown[]) => void) => {
      mocks.listeners.set(channel, listener)
      return vi.fn()
    }
  },
  emitDesktopEvent: mocks.emit
}))

class Socket {
  static instances: Socket[] = []
  readyState = 1
  onopen: (() => void) | null = null
  onmessage: ((event: { data: string }) => void) | null = null
  onerror: (() => void) | null = null
  onclose: (() => void) | null = null
  close = vi.fn(() => {
    this.readyState = 3
  })
  constructor(public url: string) {
    Socket.instances.push(this)
  }
}

let manager: MihomoSocketManager
let controlledConfig: Partial<MihomoConfig>
beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('window', { setTimeout, clearTimeout })
  vi.stubGlobal('document', { hidden: false })
  vi.stubGlobal('WebSocket', Socket)
  mocks.listeners.clear()
  mocks.invoke.mockResolvedValue({ connectionInterval: 500 })
  mocks.emit.mockClear()
  Socket.instances = []
  controlledConfig = { 'log-level': 'info' }
  manager = new MihomoSocketManager({
    readAppConfig: (force) => mocks.invoke('getAppConfig', force),
    getControllerUrl: async () => null,
    getRuntimeConfig: async () => ({}) as MihomoConfig,
    readTauriControledMihomoConfig: () => controlledConfig,
    invalidateRuntimeConfigCache: vi.fn()
  })
  manager.writeTauriControllerUrl('http://127.0.0.1:9090')
  manager.installTauriBridgeLifecycle()
  manager.startTauriMihomoEventBridge()
})

afterEach(() => {
  manager.stopTauriMihomoEventBridge()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('keeps sockets across appearance updates and reconnects only changed intervals', async () => {
  const release = manager.retainTauriConnectionsBridge()
  manager.retainTauriLogsBridge()
  await vi.waitFor(() => expect(Socket.instances).toHaveLength(2))
  expect(Socket.instances.map((socket) => socket.url)).toEqual([
    'ws://127.0.0.1:9090/logs?level=info',
    'ws://127.0.0.1:9090/connections?interval=500'
  ])
  const [logs, connections] = Socket.instances
  mocks.listeners.get('appConfigUpdated')!()
  await vi.advanceTimersByTimeAsync(0)
  expect(Socket.instances).toHaveLength(2)
  expect(connections.close).not.toHaveBeenCalled()
  mocks.invoke.mockResolvedValue({ connectionInterval: 1000 })
  mocks.listeners.get('appConfigUpdated')!()
  await vi.waitFor(() => expect(Socket.instances).toHaveLength(3))
  expect(connections.close).toHaveBeenCalledOnce()
  expect(logs.close).not.toHaveBeenCalled()
  expect(Socket.instances.at(-1)?.url).toContain('interval=1000')
  release()
  expect(Socket.instances.at(-1)?.close).toHaveBeenCalledOnce()
})

it('preserves healthy sockets when another socket disconnects', async () => {
  manager.retainTauriMemoryBridge()
  manager.retainTauriConnectionsBridge()
  await vi.waitFor(() => expect(Socket.instances).toHaveLength(2))
  const memory = Socket.instances.find((socket) => socket.url.endsWith('/memory'))!
  const connections = Socket.instances.find((socket) => socket.url.includes('/connections'))!
  connections.onerror!()
  await vi.advanceTimersByTimeAsync(1200)
  expect(memory.close).not.toHaveBeenCalled()
  expect(Socket.instances.filter((socket) => socket.url.endsWith('/memory'))).toHaveLength(1)
  expect(Socket.instances.filter((socket) => socket.url.includes('/connections'))).toHaveLength(2)
  memory.onmessage!({ data: '{"inuse":42}' })
  expect(mocks.emit).toHaveBeenCalledWith('mihomoMemory', { inuse: 42 })
})

it('discards a pending connections request after its last consumer releases', async () => {
  let resolve!: (value: { connectionInterval: number }) => void
  mocks.invoke.mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done
      })
  )
  const release = manager.retainTauriConnectionsBridge()
  release()
  resolve({ connectionInterval: 500 })
  await vi.advanceTimersByTimeAsync(0)
  expect(Socket.instances).toHaveLength(0)
})

it('resubscribes logs after the config cache catches up with the update event', () => {
  manager.retainTauriMemoryBridge()
  const release = manager.retainTauriLogsBridge()
  const memory = Socket.instances.find((socket) => socket.url.endsWith('/memory'))!
  const oldLogs = Socket.instances.find((socket) => socket.url.includes('/logs'))!
  const oldOnMessage = oldLogs.onmessage!

  // The backend event can arrive before the asynchronous config read completes.
  mocks.listeners.get('controledMihomoConfigUpdated')!()
  expect(oldLogs.close).not.toHaveBeenCalled()
  controlledConfig = { 'log-level': 'error' }
  manager.refreshTauriLogsSocket()

  expect(oldLogs.close).toHaveBeenCalledOnce()
  const logs = Socket.instances.at(-1)!
  expect(logs.url).toBe('ws://127.0.0.1:9090/logs?level=error')
  expect(memory.close).not.toHaveBeenCalled()
  oldOnMessage({ data: '{"type":"info","payload":"stale"}' })
  expect(mocks.emit).not.toHaveBeenCalled()
  logs.onmessage!({ data: '{"type":"error","payload":"failure"}' })
  expect(mocks.emit).toHaveBeenCalledWith('mihomoLogs', { type: 'error', payload: 'failure' })

  manager.refreshTauriLogsSocket()
  expect(Socket.instances).toHaveLength(3)
  release()
  manager.refreshTauriLogsSocket()
  expect(Socket.instances).toHaveLength(3)
})

it('attaches controller secret token to WebSocket URLs and updates on coreStarted', async () => {
  controlledConfig = { 'log-level': 'info', secret: 'my-secret' }
  mocks.listeners.get('controledMihomoConfigUpdated')!()
  const releaseMemory = manager.retainTauriMemoryBridge()
  const releaseLogs = manager.retainTauriLogsBridge()
  const releaseConnections = manager.retainTauriConnectionsBridge()
  await vi.waitFor(() => expect(Socket.instances).toHaveLength(3))

  expect(Socket.instances.map((socket) => socket.url)).toEqual([
    'ws://127.0.0.1:9090/memory?token=my-secret',
    'ws://127.0.0.1:9090/logs?level=info&token=my-secret',
    'ws://127.0.0.1:9090/connections?interval=500&token=my-secret'
  ])

  mocks.listeners.get('core-started')!({
    controller: '127.0.0.1:9091',
    secret: 'rotated secret+1'
  })
  await vi.waitFor(() => expect(Socket.instances).toHaveLength(6))
  expect(Socket.instances.slice(3).map((socket) => socket.url)).toEqual([
    'ws://127.0.0.1:9091/memory?token=rotated+secret%2B1',
    'ws://127.0.0.1:9091/logs?level=info&token=rotated+secret%2B1',
    'ws://127.0.0.1:9091/connections?interval=500&token=rotated+secret%2B1'
  ])

  mocks.listeners.get('core-started')!({
    controller: '127.0.0.1:9091',
    secret: ''
  })
  await vi.waitFor(() => expect(Socket.instances).toHaveLength(9))
  expect(Socket.instances.slice(6).map((socket) => socket.url)).toEqual([
    'ws://127.0.0.1:9091/memory',
    'ws://127.0.0.1:9091/logs?level=info',
    'ws://127.0.0.1:9091/connections?interval=500'
  ])

  releaseMemory()
  releaseLogs()
  releaseConnections()
})

it('resolves profile-level controller secret from getRuntimeConfig when controlled config has none', async () => {
  const secretManager = new MihomoSocketManager({
    readAppConfig: async () => ({ connectionInterval: 500 }),
    getControllerUrl: async () => null,
    getRuntimeConfig: async () =>
      ({
        'external-controller': '127.0.0.1:9092',
        secret: 'profile-secret'
      }) as MihomoConfig,
    readTauriControledMihomoConfig: () => ({ 'log-level': 'info' }),
    invalidateRuntimeConfigCache: vi.fn()
  })
  secretManager.writeTauriControllerUrl('http://127.0.0.1:9092')
  secretManager.startTauriMihomoEventBridge()
  const release = secretManager.retainTauriMemoryBridge()

  await vi.waitFor(() =>
    expect(Socket.instances.at(-1)?.url).toBe('ws://127.0.0.1:9092/memory?token=profile-secret')
  )
  release()
  secretManager.stopTauriMihomoEventBridge()
})

it('stops active sockets when appConfigResetEventName fires', async () => {
  const windowListeners = new Map<string, () => void>()
  vi.stubGlobal('window', {
    setTimeout,
    clearTimeout,
    addEventListener: (type: string, listener: () => void) => {
      windowListeners.set(type, listener)
    }
  })

  const resetAwareManager = new MihomoSocketManager({
    readAppConfig: async () => ({ connectionInterval: 500 }),
    getControllerUrl: async () => null,
    getRuntimeConfig: async () => ({}) as MihomoConfig,
    readTauriControledMihomoConfig: () => ({ 'log-level': 'info' }),
    invalidateRuntimeConfigCache: vi.fn(),
    appConfigResetEventName: 'routex:app-config-reset'
  })
  resetAwareManager.writeTauriControllerUrl('http://127.0.0.1:9094')
  resetAwareManager.installTauriBridgeLifecycle()
  resetAwareManager.retainTauriMemoryBridge()
  await vi.waitFor(() => expect(Socket.instances).toHaveLength(1))
  const socket = Socket.instances[0]

  windowListeners.get('routex:app-config-reset')?.()
  expect(socket.close).toHaveBeenCalledOnce()
})

it('does not replace a coreStarted secret with a stale runtime config response', async () => {
  let resolveRuntimeConfig!: (config: MihomoConfig) => void
  const staleManager = new MihomoSocketManager({
    readAppConfig: async () => ({ connectionInterval: 500 }),
    getControllerUrl: async () => null,
    getRuntimeConfig: () =>
      new Promise((resolve) => {
        resolveRuntimeConfig = resolve
      }),
    readTauriControledMihomoConfig: () => ({ 'log-level': 'info' }),
    invalidateRuntimeConfigCache: vi.fn()
  })
  staleManager.writeTauriControllerUrl('http://127.0.0.1:9093')
  staleManager.installTauriBridgeLifecycle()
  const release = staleManager.retainTauriMemoryBridge()

  mocks.listeners.get('core-started')!({
    controller: '127.0.0.1:9093',
    secret: 'current-secret'
  })
  resolveRuntimeConfig({ secret: 'stale-secret' } as MihomoConfig)
  await vi.advanceTimersByTimeAsync(0)
  release()
  const releaseReconnected = staleManager.retainTauriMemoryBridge()

  await vi.waitFor(() =>
    expect(Socket.instances.at(-1)?.url).toBe(
      'ws://127.0.0.1:9093/memory?token=current-secret'
    )
  )
  releaseReconnected()
  staleManager.stopTauriMihomoEventBridge()
})

it('skips reading appConfig on appConfigUpdated when no connections bridge is active', async () => {
  mocks.invoke.mockClear()
  mocks.listeners.get('appConfigUpdated')!()
  await vi.advanceTimersByTimeAsync(0)
  expect(mocks.invoke).not.toHaveBeenCalled()
})

it('backs off reconnect delays exponentially and resets after a socket opens', async () => {
  const release = manager.retainTauriMemoryBridge()
  await vi.waitFor(() => expect(Socket.instances).toHaveLength(1))

  Socket.instances[0].onerror!()
  await vi.advanceTimersByTimeAsync(1199)
  expect(Socket.instances).toHaveLength(1)
  await vi.advanceTimersByTimeAsync(1)
  expect(Socket.instances).toHaveLength(2)

  // Second consecutive failure backs off to 2400ms
  Socket.instances[1].onerror!()
  await vi.advanceTimersByTimeAsync(2399)
  expect(Socket.instances).toHaveLength(2)
  await vi.advanceTimersByTimeAsync(1)
  expect(Socket.instances).toHaveLength(3)

  // Opening resets the backoff back to 1200ms
  Socket.instances[2].onopen!()
  Socket.instances[2].onerror!()
  await vi.advanceTimersByTimeAsync(1200)
  expect(Socket.instances).toHaveLength(4)

  release()
})

it('pauses connections and memory sockets while hidden and resumes on visibility', async () => {
  const docTarget = Object.assign(new EventTarget(), { hidden: false })
  vi.stubGlobal('document', docTarget)

  const visibilityManager = new MihomoSocketManager({
    readAppConfig: async () => ({ connectionInterval: 500 }),
    getControllerUrl: async () => null,
    getRuntimeConfig: async () => ({}) as MihomoConfig,
    readTauriControledMihomoConfig: () => ({ 'log-level': 'info' }),
    invalidateRuntimeConfigCache: vi.fn()
  })
  visibilityManager.writeTauriControllerUrl('http://127.0.0.1:9095')
  visibilityManager.installTauriBridgeLifecycle()
  visibilityManager.startTauriMihomoEventBridge()

  const releaseMemory = visibilityManager.retainTauriMemoryBridge()
  const releaseLogs = visibilityManager.retainTauriLogsBridge()
  const releaseConnections = visibilityManager.retainTauriConnectionsBridge()
  await vi.waitFor(() => expect(Socket.instances).toHaveLength(3))

  const [memory, logs, connections] = Socket.instances
  docTarget.hidden = true
  docTarget.dispatchEvent(new Event('visibilitychange'))

  expect(memory.close).toHaveBeenCalledOnce()
  expect(connections.close).toHaveBeenCalledOnce()
  expect(logs.close).not.toHaveBeenCalled()

  // Resuming visibility restores connections and memory sockets without recreating logs.
  docTarget.hidden = false
  docTarget.dispatchEvent(new Event('visibilitychange'))
  await vi.waitFor(() => expect(Socket.instances).toHaveLength(5))
  expect(Socket.instances.slice(3).map((socket) => socket.url)).toEqual([
    'ws://127.0.0.1:9095/memory',
    'ws://127.0.0.1:9095/connections?interval=500'
  ])

  releaseMemory()
  releaseLogs()
  releaseConnections()
  visibilityManager.stopTauriMihomoEventBridge()
})
