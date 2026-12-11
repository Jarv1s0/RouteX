import { useConnectionsStore } from '@renderer/store/use-connections-store'

// Hook proxies to the connections store
export const useConnections = () => {
  const connections = useConnectionsStore((state) => state.activeConnections)
  const connectionCount = useConnectionsStore((state) => state.connectionCount)
  const loading = useConnectionsStore((state) => state.loading)
  const memory = useConnectionsStore((state) => state.memory)

  return {
    connections,
    connectionCount,
    loading,
    memory
  }
}
