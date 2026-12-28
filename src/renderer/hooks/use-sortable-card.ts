import { defaultAnimateLayoutChanges, useSortable, type AnimateLayoutChanges } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { type CSSProperties, useEffect, useRef, useState } from 'react'

const SMOOTH_SORTABLE_TRANSITION = {
  duration: 220,
  easing: 'cubic-bezier(0.22, 1, 0.36, 1)'
}

const animateLayoutChangesForOverlay: AnimateLayoutChanges = (args) =>
  args.isSorting || args.wasDragging ? false : defaultAnimateLayoutChanges(args)

interface UseSortableCardOptions {
  id: string
  releaseDelayMs?: number
  useOverlay?: boolean
}

export function useSortableCard({
  id,
  releaseDelayMs = 150,
  useOverlay = false
}: UseSortableCardOptions) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform: rawTransform,
    transition,
    isDragging
  } = useSortable({
    id,
    ...(useOverlay
      ? {
          transition: SMOOTH_SORTABLE_TRANSITION,
          animateLayoutChanges: animateLayoutChangesForOverlay
        }
      : {})
  })

  const [suppressPress, setSuppressPress] = useState(false)
  const dragReleaseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const wasDraggingRef = useRef(false)
  if (isDragging && !suppressPress) {
    setSuppressPress(true)
  }

  useEffect(() => {
    if (dragReleaseTimerRef.current) {
      clearTimeout(dragReleaseTimerRef.current)
      dragReleaseTimerRef.current = null
    }

    if (isDragging) {
      wasDraggingRef.current = true
      return
    }

    if (wasDraggingRef.current) {
      dragReleaseTimerRef.current = setTimeout(() => {
        setSuppressPress(false)
        dragReleaseTimerRef.current = null
      }, releaseDelayMs)
      wasDraggingRef.current = false
    }

    return () => {
      if (dragReleaseTimerRef.current) {
        clearTimeout(dragReleaseTimerRef.current)
        dragReleaseTimerRef.current = null
      }
    }
  }, [isDragging, releaseDelayMs])

  const transform =
    useOverlay && isDragging
      ? null
      : rawTransform
        ? { x: rawTransform.x, y: rawTransform.y, scaleX: 1, scaleY: 1 }
        : null

  const wrapperStyle: CSSProperties = {
    position: 'relative',
    transform: CSS.Transform.toString(transform),
    transition: useOverlay && isDragging ? undefined : transition,
    zIndex: !useOverlay && isDragging ? 'calc(infinity)' : undefined,
    opacity: useOverlay && isDragging ? 0 : undefined
  }

  return {
    attributes,
    listeners,
    setNodeRef,
    wrapperStyle,
    isDragging,
    suppressPress
  }
}
