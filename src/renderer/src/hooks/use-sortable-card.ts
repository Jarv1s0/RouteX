import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { type CSSProperties, useEffect, useRef, useState } from 'react'

interface UseSortableCardOptions {
  id: string
  releaseDelayMs?: number
}

export function useSortableCard({ id, releaseDelayMs = 150 }: UseSortableCardOptions) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform: rawTransform,
    transition,
    isDragging
  } = useSortable({ id })

  const [suppressPress, setSuppressPress] = useState(false)
  const dragReleaseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const wasDraggingRef = useRef(false)

  useEffect(() => {
    if (dragReleaseTimerRef.current) {
      clearTimeout(dragReleaseTimerRef.current)
      dragReleaseTimerRef.current = null
    }

    if (isDragging) {
      wasDraggingRef.current = true
      setSuppressPress(true)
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

  const transform = rawTransform
    ? { x: rawTransform.x, y: rawTransform.y, scaleX: 1, scaleY: 1 }
    : null

  const wrapperStyle: CSSProperties = {
    position: 'relative',
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 'calc(infinity)' : undefined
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
