import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent
} from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { ModalBody } from '@heroui/react'
import BaseModal, { BaseModalHeader } from '@renderer/components/base/base-modal'
import EmptyState from '@renderer/components/base/empty-state'
import { useI18n } from '@renderer/i18n'
import { notifyError } from '@renderer/utils/notify'
import { ArrowUpDown, GripVertical } from 'lucide-react'
import React, { useMemo } from 'react'

interface ProxyGroupSortModalProps {
  groups: ControllerMixedGroup[]
  groupOrder: string[]
  onClose: () => void
  patchAppConfig: (value: Partial<AppConfig>) => Promise<void>
  title: string
  description: string
}

interface SortableGroupItemProps {
  name: string
  nodeCount: number
  index: number
}

const SortableGroupItem: React.FC<SortableGroupItemProps> = ({ name, nodeCount, index }) => {
  const { t } = useI18n()
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: name
  })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 1000 : undefined,
    opacity: isDragging ? 0.6 : 1
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      className="flex items-center gap-2.5 rounded-xl border border-default-200/50 bg-default-100/60 px-3 py-2 cursor-grab transition-colors hover:bg-default-200/60 active:cursor-grabbing dark:border-white/[0.07] dark:bg-[#1E222A]/88 dark:hover:bg-[#252A34]/95"
    >
      <GripVertical className="shrink-0 text-base text-foreground/55" />
      <span className="w-5 shrink-0 text-center text-xs font-medium text-foreground/70">
        {index + 1}
      </span>
      <span className="min-w-0 flex-1 truncate text-sm font-medium">{name}</span>
      <span className="shrink-0 text-xs text-foreground/70">
        {t('proxies.groupNodeCount', { count: nodeCount })}
      </span>
    </div>
  )
}

const ProxyGroupSortModal: React.FC<ProxyGroupSortModalProps> = ({
  groups,
  groupOrder,
  onClose,
  patchAppConfig,
  title,
  description
}) => {
  const { t } = useI18n()

  const sortedGroups = useMemo(() => {
    if (groupOrder.length === 0) return groups
    const orderMap = new Map(groupOrder.map((name, index) => [name, index]))
    return [...groups].sort((a, b) => {
      const aIndex = orderMap.get(a.name) ?? Infinity
      const bIndex = orderMap.get(b.name) ?? Infinity
      return aIndex - bIndex
    })
  }, [groups, groupOrder])

  const sortedGroupNames = useMemo(() => sortedGroups.map((g) => g.name), [sortedGroups])

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }))

  const handleDragEnd = async (event: DragEndEvent) => {
    try {
      const { active, over } = event
      if (over && active.id !== over.id) {
        const oldIndex = sortedGroupNames.indexOf(active.id as string)
        const newIndex = sortedGroupNames.indexOf(over.id as string)
        const newOrder = arrayMove(sortedGroupNames, oldIndex, newIndex)
        await patchAppConfig({ groupOrder: newOrder })
      }
    } catch (error) {
      notifyError(error)
    }
  }

  return (
    <BaseModal size="sm" maxWidthPx={520} onClose={onClose}>
      <BaseModalHeader title={title} subtitle={description} onClose={onClose} />
      <ModalBody className="px-6 pt-1 pb-6">
        {sortedGroups.length === 0 ? (
          <div className="py-6">
            <EmptyState icon={<ArrowUpDown />} title={t('proxies.noGroupsToSort')} />
          </div>
        ) : (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
          >
            <SortableContext items={sortedGroupNames} strategy={verticalListSortingStrategy}>
              <div className="flex max-h-[400px] flex-col gap-1.5 overflow-y-auto pr-1">
                {sortedGroups.map((group, index) => (
                  <SortableGroupItem
                    key={group.name}
                    name={group.name}
                    nodeCount={group.all?.length ?? 0}
                    index={index}
                  />
                ))}
              </div>
            </SortableContext>
          </DndContext>
        )}
      </ModalBody>
    </BaseModal>
  )
}

export default ProxyGroupSortModal
