import { notifyError } from '@renderer/utils/notify'
import { ModalBody, Chip } from '@heroui/react'
import React, { useMemo } from 'react'
import { useAppConfig } from '@renderer/hooks/use-app-config'
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent
} from '@dnd-kit/core'
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  rectSortingStrategy
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { RefreshCw } from 'lucide-react'
import BaseModal, { BaseModalHeader } from '@renderer/components/base/base-modal'
import { useI18n, type TranslationKey } from '@renderer/i18n'
import AppSwitch from '@renderer/components/base/app-switch'
import SettingButton from '@renderer/components/base/setting-button'
import { useConnectionTable } from '@renderer/hooks/use-connection-table'
import { DEFAULT_COLUMNS } from '@renderer/components/connections/columns'
import {
  MODAL_SETTING_BODY_CLASSNAME,
  MODAL_SETTING_MODAL_OVERRIDES,
  ModalSettingRow,
  ModalSettingSection
} from '@renderer/components/base/modal-setting-section'

const NO_CONNECTIONS: ControllerConnectionDetail[] = []

// 所有可用的表格列
const ALL_COLUMNS = [
  { key: 'close', labelKey: 'connections.column.close' },
  { key: 'host', labelKey: 'connections.column.host' },
  { key: 'process', labelKey: 'connections.column.process' },
  { key: 'type', labelKey: 'connections.column.type' },
  { key: 'rule', labelKey: 'connections.column.rule' },
  { key: 'chains', labelKey: 'connections.column.chains' },
  { key: 'downloadSpeed', labelKey: 'connections.column.downloadSpeed' },
  { key: 'uploadSpeed', labelKey: 'connections.column.uploadSpeed' },
  { key: 'download', labelKey: 'connections.column.download' },
  { key: 'upload', labelKey: 'connections.column.upload' },
  { key: 'time', labelKey: 'connections.column.time' },
  { key: 'sourceIP', labelKey: 'connections.column.sourceIP' },
  { key: 'sourcePort', labelKey: 'connections.column.sourcePort' },
  { key: 'destinationIP', labelKey: 'connections.column.destinationIP' },
  { key: 'sniffHost', labelKey: 'connections.column.sniffHost' },
  { key: 'inboundName', labelKey: 'connections.column.inboundName' },
  { key: 'inboundUser', labelKey: 'connections.column.inboundUser' }
]

interface Props {
  onClose: () => void
}

// 可排序的 Chip 组件
const SortableChip: React.FC<{
  id: string
  label: string
  isSelected: boolean
  onToggle: () => void
}> = ({ id, label, isSelected, onToggle }) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id
  })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.55 : 1,
    zIndex: isDragging ? 1000 : undefined
  }

  return (
    <div ref={setNodeRef} style={style} {...attributes} {...listeners} aria-pressed={isSelected}>
      <Chip
        variant="flat"
        radius="full"
        size="sm"
        className={`cursor-grab active:cursor-grabbing select-none transition-colors ${
          isSelected
            ? 'bg-primary/14 text-primary hover:bg-primary/20 dark:bg-primary/20'
            : 'bg-default-100/80 text-foreground/65 hover:bg-default-200/75 hover:text-foreground dark:bg-white/[0.05] dark:hover:bg-white/[0.09]'
        }`}
        classNames={{
          content: 'px-1.5 text-xs font-medium'
        }}
        onClick={(e) => {
          e.stopPropagation()
          onToggle()
        }}
      >
        {label}
      </Chip>
    </div>
  )
}

const ConnectionSettingModal: React.FC<Props> = (props) => {
  const { onClose } = props
  const { t } = useI18n()
  const { appConfig, patchAppConfig } = useAppConfig()

  const { displayIcon = true, displayAppName = true, connectionTableColumns } = appConfig || {}

  const table = useConnectionTable(NO_CONNECTIONS)

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 5
      }
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates
    })
  )

  // 获取所有列的排序顺序（已选中的在前，未选中的在后）
  const sortedColumns = useMemo(() => {
    const selected = table.getVisibleLeafColumns().map((column) => column.id)
    return [
      ...selected,
      ...ALL_COLUMNS.filter((column) => !selected.includes(column.key)).map((column) => column.key)
    ]
    // Table getters read mutable state; the table object itself keeps its identity.
    // eslint-disable-next-line @eslint-react/exhaustive-deps
  }, [table, table.state.columnOrder, table.state.columnVisibility, table.state.columnPinning])

  const isDefaultColumns =
    !connectionTableColumns ||
    (connectionTableColumns.length === DEFAULT_COLUMNS.length &&
      connectionTableColumns.every((col, index) => col === DEFAULT_COLUMNS[index]))

  const toggleColumn = (key: string): void => {
    table.getColumn(key)?.toggleVisibility()
  }

  const handleDragEnd = (event: DragEndEvent): void => {
    const { active, over } = event
    if (!over || active.id === over.id) return

    const oldIndex = sortedColumns.indexOf(active.id as string)
    const newIndex = sortedColumns.indexOf(over.id as string)
    const newOrder = arrayMove(sortedColumns, oldIndex, newIndex)

    table.setColumnOrder(newOrder)
  }

  return (
    <BaseModal
      classNames={MODAL_SETTING_MODAL_OVERRIDES}
      size="md"
      maxWidthPx={640}
      onClose={onClose}
    >
      <BaseModalHeader title={t('page.connections.settings')} variant="compact" onClose={onClose} />
      <ModalBody className={MODAL_SETTING_BODY_CLASSNAME}>
          <ModalSettingSection title={t('connections.section.general')}>
            <ModalSettingRow title={t('connections.showAppIcon')}>
              <AppSwitch
                size="sm"
                aria-label={t('connections.showAppIcon')}
                isSelected={displayIcon}
                onValueChange={(v) => {
                  patchAppConfig({ displayIcon: v }).catch((error) => notifyError(error))
                }}
              />
            </ModalSettingRow>

            <ModalSettingRow title={t('connections.showAppName')}>
              <AppSwitch
                size="sm"
                aria-label={t('connections.showAppName')}
                isSelected={displayAppName}
                onValueChange={(v) => {
                  patchAppConfig({ displayAppName: v }).catch((error) => notifyError(error))
                }}
              />
            </ModalSettingRow>
          </ModalSettingSection>

          <ModalSettingSection title={t('connections.customColumns')}>
            <div className="px-3.5 py-3">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-foreground/70">
                  {t('connections.customColumnsHelp')}
                </span>
                <SettingButton
                  isDisabled={isDefaultColumns}
                  startContent={<RefreshCw className="text-[14px]" />}
                  onPress={() => {
                    patchAppConfig({ connectionTableColumns: DEFAULT_COLUMNS }).catch((error) =>
                      notifyError(error)
                    )
                  }}
                >
                  {t('common.reset')}
                </SettingButton>
              </div>
              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragEnd={handleDragEnd}
              >
                <SortableContext items={sortedColumns} strategy={rectSortingStrategy}>
                  <div className="flex flex-wrap gap-2">
                    {sortedColumns.map((key) => {
                      const col = ALL_COLUMNS.find((c) => c.key === key)
                      if (!col) return null
                      return (
                        <SortableChip
                          key={col.key}
                          id={col.key}
                          label={t(col.labelKey as TranslationKey)}
                          isSelected={table.getColumn(col.key)?.getIsVisible() ?? false}
                          onToggle={() => toggleColumn(col.key)}
                        />
                      )
                    })}
                  </div>
                </SortableContext>
              </DndContext>
            </div>
          </ModalSettingSection>
        </ModalBody>
    </BaseModal>
  )
}

export default ConnectionSettingModal
