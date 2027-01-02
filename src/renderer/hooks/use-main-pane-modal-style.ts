import type { CSSProperties } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { useAppStore } from '@renderer/store/use-app-store'
import { getMainPaneModalContentStyle } from '@renderer/utils/modal-styles'

export function useMainPaneModalContentStyle(
  maxWidthPx?: number,
  viewportPaddingPx?: number
): CSSProperties {
  const { collapseSidebar, siderWidth } = useAppStore(
    useShallow((state) => ({
      collapseSidebar: state.appConfig?.collapseSidebar ?? false,
      siderWidth: state.appConfig?.siderWidth ?? 220
    }))
  )

  return getMainPaneModalContentStyle({
    collapseSidebar,
    siderWidth,
    maxWidthPx,
    viewportPaddingPx
  })
}
