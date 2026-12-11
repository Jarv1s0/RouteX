import { useEffect } from 'react'
import {
  releaseGroupsListeners,
  retainGroupsListeners,
  useGroupsStore
} from '@renderer/store/use-groups-store'

// Hook proxies to the groups store
export const useGroups = () => {
  const groups = useGroupsStore((state) => state.groups)
  const isLoading = useGroupsStore((state) => state.isLoading)
  const fetchGroups = useGroupsStore((state) => state.fetchGroups)

  useEffect(() => {
    retainGroupsListeners()
    return () => {
      releaseGroupsListeners()
    }
  }, [])

  return {
    groups,
    mutate: fetchGroups, // Alias for SWR mutate compatibility
    isLoading
  }
}
