/// <reference lib="webworker" />

import {
  hasConnectionMetadataChanged,
  normalizeConnectionMetadata
} from '@renderer/utils/connection-metadata'

export interface ExtendedConnection extends ControllerConnectionDetail {
  isActive: boolean
  downloadSpeed: number
  uploadSpeed: number
  completedAt?: string
}

type ConnectionSpeedSample = {
  upload: number
  download: number
  at: number
}

type ConnectionTrafficSample = Pick<ControllerConnectionDetail, 'id' | 'upload' | 'download'>

let speedSamples = new Map<string, ConnectionSpeedSample>()
let prevActiveMap = new Map<string, ExtendedConnection>()
let prevClosed: ExtendedConnection[] = []

function releaseWorkerState(clearClosed: boolean): void {
  speedSamples = new Map()
  prevActiveMap = new Map()
  if (clearClosed) {
    prevClosed = []
  }
}

function updateSpeedSamples(
  connections: ConnectionTrafficSample[],
  activeIds: Set<string>,
  now: number
) {
  connections.forEach((connection) => {
    speedSamples.set(connection.id, {
      upload: Math.max(0, connection.upload || 0),
      download: Math.max(0, connection.download || 0),
      at: now
    })
  })

  speedSamples.forEach((_sample, id) => {
    if (!activeIds.has(id)) {
      speedSamples.delete(id)
    }
  })
}

self.onmessage = (event: MessageEvent) => {
  const { type, payload, generation } = event.data

  if (type === 'sample') {
    const { connections, now } = payload as {
      connections: ConnectionTrafficSample[]
      now: number
    }
    if (!connections) return

    const activeIds = new Set(connections.map((connection) => connection.id))
    updateSpeedSamples(connections, activeIds, now)
  } else if (type === 'process') {
    const { connections, isPaused, isHidden, isBaseline, now } = payload as {
      connections: ControllerConnectionDetail[]
      isPaused: boolean
      isHidden: boolean
      isBaseline: boolean
      now: number
    }

    if (!connections) return

    const activeIds = new Set<string>()
    for (let i = 0; i < connections.length; i++) {
      activeIds.add(connections[i].id)
    }

    if (isPaused || isHidden) {
      updateSpeedSamples(connections, activeIds, now)
      return
    }

    const newActive: ExtendedConnection[] = connections.map((conn) => {
      const prev = prevActiveMap.get(conn.id)
      const previousSample = speedSamples.get(conn.id)
      const elapsedMs = previousSample ? Math.max(1, now - previousSample.at) : 0

      const downloadSpeed =
        previousSample && !isBaseline
          ? Math.round((Math.max(0, conn.download - previousSample.download) * 1000) / elapsedMs)
          : prev?.downloadSpeed || 0

      const uploadSpeed =
        previousSample && !isBaseline
          ? Math.round((Math.max(0, conn.upload - previousSample.upload) * 1000) / elapsedMs)
          : prev?.uploadSpeed || 0

      const metadata = normalizeConnectionMetadata(conn.metadata)
      const metadataChanged = hasConnectionMetadataChanged(prev?.metadata, metadata)

      if (
        prev &&
        !metadataChanged &&
        prev.upload === conn.upload &&
        prev.download === conn.download &&
        prev.chains?.[0] === conn.chains?.[0] &&
        prev.rule === conn.rule &&
        prev.start === conn.start
      ) {
        if (
          downloadSpeed === 0 &&
          uploadSpeed === 0 &&
          prev.downloadSpeed === 0 &&
          prev.uploadSpeed === 0
        ) {
          return prev
        }
      }

      return {
        ...conn,
        metadata,
        isActive: true,
        downloadSpeed: Math.max(0, downloadSpeed),
        uploadSpeed: Math.max(0, uploadSpeed)
      }
    })

    updateSpeedSamples(connections, activeIds, now)

    const newlyClosed: ExtendedConnection[] = []
    let completedAt: string | undefined
    for (const c of prevActiveMap.values()) {
      if (!activeIds.has(c.id)) {
        completedAt ??= new Date(now).toISOString()
        newlyClosed.push({
          ...c,
          isActive: false,
          downloadSpeed: 0,
          uploadSpeed: 0,
          completedAt
        })
      }
    }

    let nextClosed = prevClosed
    const closedChanged = newlyClosed.length > 0
    if (closedChanged) {
      nextClosed = [...newlyClosed, ...prevClosed]
      if (nextClosed.length > 500) {
        nextClosed = nextClosed.slice(0, 500)
      }
    }

    const nextActiveMap = new Map<string, ExtendedConnection>()
    for (let i = 0; i < newActive.length; i++) {
      const connection = newActive[i]
      nextActiveMap.set(connection.id, connection)
    }
    prevActiveMap = nextActiveMap
    prevClosed = nextClosed

    self.postMessage({
      type: 'process_result',
      generation,
      payload: {
        activeConnections: newActive,
        ...(closedChanged ? { closedConnections: nextClosed } : {}),
        connectionCount: newActive.length
      }
    })
  } else if (type === 'trashClosedConnection') {
    const { id } = payload
    prevClosed = prevClosed.filter((c) => c.id !== id)
    self.postMessage({
      type: 'closed_update',
      generation,
      payload: { closedConnections: prevClosed }
    })
  } else if (type === 'trashAllClosedConnections') {
    prevClosed = []
    self.postMessage({
      type: 'closed_update',
      generation,
      payload: { closedConnections: prevClosed }
    })
  } else if (type === 'release') {
    releaseWorkerState(payload?.clearClosed !== false)
  }
}
