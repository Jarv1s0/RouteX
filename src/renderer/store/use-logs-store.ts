import { create } from 'zustand'
import { ON, onIpc } from '@renderer/utils/ipc-channels'
import { retainTauriLogsBridge } from '@renderer/api/mihomo'
import throttle from '@renderer/utils/throttle'

interface LogsState {
  logs: ControllerLog[]
  paused: boolean

  // Actions
  addLog: (log: ControllerLog) => void
  setLogs: (logs: ControllerLog[]) => void
  clearLogs: () => void
  setPaused: (paused: boolean) => void
  initializeListeners: () => void
  cleanupListeners: () => void
}

// Global buffer to avoid frequent state updates if not needed,
// or we just throttle the setState.
// The previous implementation used a global object `cachedLogs`.
// We can replicate that but inside the store module scope.

const logBuffer: ControllerLog[] = []
const LOG_BUFFER_LIMIT = 500
const LOG_BUFFER_COMPACT_THRESHOLD = 600
let nextLogId = 1

function getVisibleLogBuffer(): ControllerLog[] {
  return logBuffer.length > LOG_BUFFER_LIMIT
    ? logBuffer.slice(logBuffer.length - LOG_BUFFER_LIMIT)
    : logBuffer.slice()
}

function formatShortLogTime(date: Date): string {
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')
  const seconds = String(date.getSeconds()).padStart(2, '0')
  const ms = String(date.getMilliseconds()).padStart(3, '0')
  return `${hours}:${minutes}:${seconds}.${ms}`
}

const updateStore = throttle(
  () => {
    useLogsStore.setState({ logs: getVisibleLogBuffer() })
  },
  500,
  { leading: true, trailing: true }
)

const handleLog = (log: ControllerLog) => {
  const now = new Date()
  log.id = nextLogId++
  log.timestamp = now.getTime()
  log.shortTime = formatShortLogTime(now)
  logBuffer.push(log)
  if (logBuffer.length >= LOG_BUFFER_COMPACT_THRESHOLD) {
    logBuffer.splice(0, logBuffer.length - LOG_BUFFER_LIMIT)
  }

  if (!useLogsStore.getState().paused && logsViewRefCount > 0) {
    updateStore()
  }
}

let currentLogsCleanup: (() => void) | null = null
let currentLogsBridgeCleanup: (() => void) | null = null
let logsListenerRefCount = 0
let logsViewRefCount = 0

function syncLogsView(): void {
  useLogsStore.setState({ logs: getVisibleLogBuffer() })
}

export const useLogsStore = create<LogsState>((set) => ({
  logs: [],
  paused: false,

  addLog: (log) => {
    handleLog(log)
  },

  setLogs: (logs) => set({ logs }),

  clearLogs: () => {
    logBuffer.length = 0
    set({ logs: [] })
  },

  setPaused: (paused) => {
    set({ paused })
    if (!paused && logsViewRefCount > 0) {
      // Sync buffer to state immediately when unpaused
      set({ logs: getVisibleLogBuffer() })
    }
  },

  initializeListeners: () => {
    currentLogsCleanup?.()
    currentLogsCleanup = onIpc(ON.mihomoLogs, handleLog)
    currentLogsBridgeCleanup?.()
    currentLogsBridgeCleanup = retainTauriLogsBridge()
  },

  cleanupListeners: () => {
    currentLogsCleanup?.()
    currentLogsCleanup = null
    currentLogsBridgeCleanup?.()
    currentLogsBridgeCleanup = null
  }
}))

export function retainLogsListeners(): void {
  logsListenerRefCount += 1
  if (logsListenerRefCount === 1) {
    useLogsStore.getState().initializeListeners()
  }
}

export function releaseLogsListeners(): void {
  if (logsListenerRefCount === 0) {
    return
  }

  logsListenerRefCount -= 1
  if (logsListenerRefCount === 0) {
    useLogsStore.getState().cleanupListeners()
  }
}

export function retainLogsView(): void {
  logsViewRefCount += 1
  syncLogsView()
}

export function releaseLogsView(): void {
  if (logsViewRefCount === 0) {
    return
  }

  logsViewRefCount -= 1
  if (logsViewRefCount === 0) {
    updateStore.cancel()
    useLogsStore.setState({ logs: [] })
  }
}
