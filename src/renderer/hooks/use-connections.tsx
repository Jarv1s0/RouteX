import { useConnectionsStore } from '@renderer/store/use-connections-store'

// Hook proxies to the connections store
export const useConnections = () => {
  const connections = useConnectionsStore((state) => state.activeConnections)
  const loading = useConnectionsStore((state) => state.loading)

  return {
    connections,
    loading
  }
}
