import { create } from 'zustand'
import { ON, onIpc } from '@renderer/utils/ipc-channels'
import { normalizeConnectionMetadata } from '@renderer/utils/connection-metadata'
import {
  isExpectedMihomoUnavailableError,
  mihomoCloseAllConnections,
  mihomoCloseConnection,
  mihomoConnections,
  onTauriBridgeConnectionsReady,
  retainTauriConnectionsBridge,
  retainTauriMemoryBridge
} from '@renderer/api/mihomo'

export interface ExtendedConnection extends ControllerConnectionDetail {
  isActive: boolean
  downloadSpeed: number
  uploadSpeed: number
  completedAt?: string
}

import ConnectionsWorker from '@renderer/workers/connections-worker?worker'

let connectionsWorker: Worker | null = null

function getConnectionsWorker(): Worker {
  if (!connectionsWorker) {
    connectionsWorker = new ConnectionsWorker()
  }
  return connectionsWorker
}

interface ConnectionsState {
  activeConnections: ExtendedConnection[]
  closedConnections: ExtendedConnection[]
  connectionCount: number
  trackedConnectionCount: number
  loading: boolean
  memory: number

  isPaused: boolean

  // Actions
  initializeListeners: (options?: { summaryOnly?: boolean }) => void
  cleanupListeners: (options?: { clearSnapshot?: boolean }) => void
  setPaused: (paused: boolean) => void

  // Management actions
  closeConnection: (id: string) => void
  closeAllConnections: () => void
  trashClosedConnection: (id: string) => void
  trashAllClosedConnections: () => void
}

type ConnectionSnapshotListener = (snapshot: ControllerConnections) => void
const connectionSnapshotListeners = new Set<ConnectionSnapshotListener>()
let latestSeedActiveConnections: ExtendedConnection[] | null = null
let latestSeedConnections: ControllerConnectionDetail[] | null = null
let warmConnectionSnapshotPromise: Promise<void> | null = null
let unavailableRetryTimer: number | null = null
let currentSessionCleanup: (() => void) | null = null
let sessionGeneration = 0
// 记录 bridge 已完成一次 connections WS 建立，连接页可借此判断是否需要补拉快照。
// 当 bridge 重启时会递增，使旧的待发 setTimeout 回调能被识别为过期。
let bridgeReadySeq = 0

function emitConnectionSnapshot(snapshot: ControllerConnections): void {
  connectionSnapshotListeners.forEach((listener) => {
    try {
      listener(snapshot)
    } catch (error) {
      console.error('Connection snapshot listener failed', error)
    }
  })
}

export function subscribeConnectionSnapshot(listener: ConnectionSnapshotListener): () => void {
  connectionSnapshotListeners.add(listener)

  return () => {
    connectionSnapshotListeners.delete(listener)
  }
}

export function warmConnectionSnapshot(): Promise<void> {
  if (warmConnectionSnapshotPromise) {
    return warmConnectionSnapshotPromise
  }

  const generation = sessionGeneration
  warmConnectionSnapshotPromise = mihomoConnections()
    .then((snapshot) => {
      if (generation !== sessionGeneration) return
      if (snapshot?.connections) {
        emitConnectionSnapshot(snapshot)
        latestSeedConnections = snapshot.connections
        useConnectionsStore.setState({
          connectionCount: snapshot.connections.length,
          trackedConnectionCount: snapshot.connections.length,
          loading: false
        })
      }
    })
    .catch(() => undefined)
    .finally(() => {
      warmConnectionSnapshotPromise = null
    })

  return warmConnectionSnapshotPromise
}

function clearUnavailableRetryTimer(): void {
  if (unavailableRetryTimer === null) {
    return
  }

  window.clearTimeout(unavailableRetryTimer)
  unavailableRetryTimer = null
}

function createSeedActiveConnections(
  connections: ControllerConnectionDetail[]
): ExtendedConnection[] {
  return connections.map((connection) => ({
    ...connection,
    metadata: normalizeConnectionMetadata(connection.metadata),
    isActive: true,
    downloadSpeed: 0,
    uploadSpeed: 0
  }))
}

type ConnectionListState = Pick<
  ConnectionsState,
  | 'activeConnections'
  | 'closedConnections'
  | 'connectionCount'
  | 'trackedConnectionCount'
  | 'loading'
>

function createEmptyConnectionState(): ConnectionListState {
  return {
    activeConnections: [],
    closedConnections: [],
    connectionCount: 0,
    trackedConnectionCount: 0,
    loading: true
  }
}

function createSeedConnectionStateFromActive(
  activeConnections: ExtendedConnection[]
): ConnectionListState {
  return {
    activeConnections,
    closedConnections: [],
    connectionCount: activeConnections.length,
    trackedConnectionCount: activeConnections.length,
    loading: false
  }
}

export const useConnectionsStore = create<ConnectionsState>((set, get) => ({
  ...createEmptyConnectionState(),
  memory: 0,
  isPaused: false,

  setPaused: (paused: boolean) => set({ isPaused: paused }),

  initializeListeners: (options = {}) => {
    get().cleanupListeners({ clearSnapshot: false })
    const generation = sessionGeneration
    const { summaryOnly = false } = options
    let disposed = false
    let lastForegroundSnapshotAt = 0
    let isBaselineSnapshot = false
    let initialSnapshotFallbackTimer: number | null = null

    if (!summaryOnly) {
      const worker = getConnectionsWorker()
      worker.onmessage = (event) => {
        if (disposed || event.data.generation !== generation) {
          return
        }

        const { type, payload } = event.data
        if (type === 'process_result') {
          const { activeConnections, closedConnections, connectionCount } = payload
          latestSeedActiveConnections = activeConnections
          set((state) => {
            const nextClosed = closedConnections ?? state.closedConnections
            return {
              activeConnections,
              ...(closedConnections !== undefined ? { closedConnections } : {}),
              connectionCount,
              trackedConnectionCount: activeConnections.length + nextClosed.length,
              loading: false
            }
          })
        } else if (type === 'closed_update') {
          const { closedConnections } = payload
          set((state) => ({
            closedConnections,
            trackedConnectionCount: state.activeConnections.length + closedConnections.length
          }))
        }
      }
    }

    const handleConnections = (info: ControllerConnections): void => {
      if (disposed || !info || !info.connections) return

      if (summaryOnly) {
        emitConnectionSnapshot(info)
        latestSeedConnections = info.connections
        latestSeedActiveConnections = null
        if (isBaselineSnapshot) {
          isBaselineSnapshot = false
        }

        set({
          activeConnections: [],
          closedConnections: [],
          connectionCount: info.connections.length,
          trackedConnectionCount: info.connections.length,
          loading: false
        })
        return
      }

      // 先把解析后的连接快照广播出去，供其他 store 复用，避免重复监听和重复 JSON.parse。
      emitConnectionSnapshot(info)

      const now = Date.now()
      const { isPaused } = get()
      const isHidden = document.hidden
      const isBaseline = isBaselineSnapshot
      if (isBaseline) {
        isBaselineSnapshot = false
      }

      if (isPaused || isHidden) {
        getConnectionsWorker().postMessage({
          type: 'sample',
          generation,
          payload: {
            connections: info.connections.map(({ id, upload, download }) => ({
              id,
              upload,
              download
            })),
            now
          }
        })
        return
      }

      getConnectionsWorker().postMessage({
        type: 'process',
        generation,
        payload: {
          connections: info.connections,
          isPaused,
          isHidden,
          isBaseline,
          now
        }
      })
    }

    const handleMemory = (info: ControllerMemory): void => {
      if (info && typeof info.inuse === 'number') {
        set({ memory: info.inuse })
      }
    }

    const scheduleConnectionsSnapshotRetry = (): void => {
      if (disposed || unavailableRetryTimer !== null || document.hidden) {
        return
      }

      unavailableRetryTimer = window.setTimeout(() => {
        unavailableRetryTimer = null
        fetchConnectionsSnapshot()
      }, 1200)
    }

    const fetchConnectionsSnapshot = (preserveSpeedBaseline = false): void => {
      if (disposed) return
      void mihomoConnections()
        .then((snapshot) => {
          if (disposed) return
          clearUnavailableRetryTimer()
          bridgeReadySeq += 1

          if (preserveSpeedBaseline) {
            // 标记本次为基线快照：handleConnections 会设 lastSnapshotAt=now，
            // 但不参与速度派生，保证下一帧 WS 推送能正常计算速度差。
            isBaselineSnapshot = true
          }

          handleConnections(snapshot)
        })
        .catch((error) => {
          if (disposed) return
          if (isExpectedMihomoUnavailableError(error)) {
            set({
              loading:
                (!latestSeedActiveConnections || latestSeedActiveConnections.length === 0) &&
                (!latestSeedConnections || latestSeedConnections.length === 0)
            })

            scheduleConnectionsSnapshotRetry()
            return
          }

          clearUnavailableRetryTimer()
        })
    }

    const handleCoreStarted = (): void => {
      scheduleConnectionsSnapshotRetry()
      fetchConnectionsSnapshot(true)
    }

    const handleVisibilityChange = (): void => {
      if (!document.hidden) {
        scheduleConnectionsSnapshotRetry()
        fetchConnectionsSnapshot(true)
      }
    }

    const handleWindowFocus = (): void => {
      if (document.hidden) {
        return
      }

      const now = Date.now()
      if (now - lastForegroundSnapshotAt < 300) {
        return
      }

      lastForegroundSnapshotAt = now
      fetchConnectionsSnapshot(true)
    }

    // Register Listeners (registerHandlers handles cleanup of old ones)
    registerHandlers(
      handleConnections,
      handleMemory,
      handleCoreStarted,
      handleVisibilityChange,
      handleWindowFocus
    )

    if (summaryOnly) {
      set({
        closedConnections: [],
        trackedConnectionCount: get().activeConnections.length
      })
    }

    if (!summaryOnly && latestSeedConnections) {
      const seedConnections = createSeedActiveConnections(latestSeedConnections)
      latestSeedActiveConnections = seedConnections
      set(createSeedConnectionStateFromActive(seedConnections))
      latestSeedConnections = null
      isBaselineSnapshot = true
    } else if (!summaryOnly && latestSeedActiveConnections) {
      set(createSeedConnectionStateFromActive(latestSeedActiveConnections))
      isBaselineSnapshot = true
    }

    // 页面需要完整连接快照时才保留 connections bridge，离开页面后释放。
    // bridge 真正收到第一条消息后补拉一次快照，兜住 dev 重启/TUN 切换窗口期。
    const releaseConnectionsBridge = retainTauriConnectionsBridge()
    const releaseMemoryBridge = retainTauriMemoryBridge()
    const cancelBridgeReady = onTauriBridgeConnectionsReady(() => {
      fetchConnectionsSnapshot(true)
    })

    const initialBridgeSeq = bridgeReadySeq
    initialSnapshotFallbackTimer = window.setTimeout(() => {
      initialSnapshotFallbackTimer = null
      if (bridgeReadySeq !== initialBridgeSeq || document.hidden) {
        return
      }
      fetchConnectionsSnapshot(true)
    }, 1500)

    // 进入连接/统计相关页面时主动拉一次当前快照，避免只等待后续增量事件导致首屏空白。
    fetchConnectionsSnapshot(true)

    currentSessionCleanup = () => {
      disposed = true
      releaseConnectionsBridge()
      releaseMemoryBridge()
      cancelBridgeReady()
      if (initialSnapshotFallbackTimer !== null) {
        window.clearTimeout(initialSnapshotFallbackTimer)
        initialSnapshotFallbackTimer = null
      }
    }
  },

  cleanupListeners: (options = {}) => {
    sessionGeneration += 1
    const { clearSnapshot = true } = options
    currentSessionCleanup?.()
    currentSessionCleanup = null
    if (connectionsWorker) {
      connectionsWorker.onmessage = null
    }
    unregisterHandlers()
    if (connectionsWorker) {
      connectionsWorker.postMessage({ type: 'release', payload: { clearClosed: true } })
    }
    if (clearSnapshot) {
      latestSeedActiveConnections = null
      latestSeedConnections = null
      set(createEmptyConnectionState())
      return
    }

    set({
      closedConnections: [],
      trackedConnectionCount: get().activeConnections.length
    })
  },

  closeConnection: (id: string) => {
    void mihomoCloseConnection(id)
  },

  trashClosedConnection: (id: string) => {
    if (!connectionsWorker) return
    connectionsWorker.postMessage({
      type: 'trashClosedConnection',
      generation: sessionGeneration,
      payload: { id }
    })
  },

  closeAllConnections: () => {
    void mihomoCloseAllConnections()
  },

  trashAllClosedConnections: () => {
    if (!connectionsWorker) return
    connectionsWorker.postMessage({
      type: 'trashAllClosedConnections',
      generation: sessionGeneration,
      payload: {}
    })
  }
}))

// Helper for listener management
let currentConnectionHandler: ((info: ControllerConnections) => void) | null = null
let currentMemoryHandler: ((info: ControllerMemory) => void) | null = null
let currentConnectionUnsubscribe: (() => void) | null = null
let currentMemoryUnsubscribe: (() => void) | null = null
let currentCoreStartedUnsubscribe: (() => void) | null = null
let currentVisibilityChangeHandler: (() => void) | null = null
let currentWindowFocusHandler: (() => void) | null = null

function registerHandlers(
  connHandler: (info: ControllerConnections) => void,
  memHandler: (info: ControllerMemory) => void,
  coreStartedHandler: () => void,
  visibilityChangeHandler: () => void,
  windowFocusHandler: () => void
) {
  unregisterHandlers()
  currentConnectionHandler = connHandler
  currentMemoryHandler = memHandler
  currentConnectionUnsubscribe = onIpc(ON.mihomoConnections, currentConnectionHandler)
  currentMemoryUnsubscribe = onIpc(ON.mihomoMemory, currentMemoryHandler)
  currentCoreStartedUnsubscribe = onIpc(ON.coreStarted, coreStartedHandler)
  currentVisibilityChangeHandler = visibilityChangeHandler
  currentWindowFocusHandler = windowFocusHandler
  document.addEventListener('visibilitychange', currentVisibilityChangeHandler)
  window.addEventListener('focus', currentWindowFocusHandler)
}

function unregisterHandlers() {
  if (currentConnectionHandler) {
    currentConnectionUnsubscribe?.()
    currentConnectionUnsubscribe = null
    currentConnectionHandler = null
  }
  if (currentMemoryHandler) {
    currentMemoryUnsubscribe?.()
    currentMemoryUnsubscribe = null
    currentMemoryHandler = null
  }
  currentCoreStartedUnsubscribe?.()
  currentCoreStartedUnsubscribe = null
  if (currentVisibilityChangeHandler) {
    document.removeEventListener('visibilitychange', currentVisibilityChangeHandler)
    currentVisibilityChangeHandler = null
  }
  if (currentWindowFocusHandler) {
    window.removeEventListener('focus', currentWindowFocusHandler)
    currentWindowFocusHandler = null
  }
  clearUnavailableRetryTimer()
}
