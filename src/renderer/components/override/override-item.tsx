import { Button, Dropdown, DropdownItem, DropdownMenu, DropdownTrigger } from '@heroui/react'
import SortableManagementCard, {
  type ManagementCardMenuItem
} from '@renderer/components/base/sortable-management-card'
import dayjs from '@renderer/utils/dayjs'
import { Key, useMemo, useState } from 'react'
import EditInfoModal from './edit-info-modal'
import EditFileModal from './edit-file-modal'
import ConfirmModal from '../base/base-confirm'
import { CARD_STYLES } from '@renderer/utils/card-styles'
import { notifyError } from '@renderer/utils/notify'
import { useI18n } from '@renderer/i18n'
import { FileCode2, SlidersHorizontal, Trash2 } from 'lucide-react'

interface Props {
  info: OverrideItem
  isActive?: boolean
  addOverrideItem: (item: Partial<OverrideItem>) => Promise<boolean | void>
  updateOverrideItem: (item: OverrideItem) => Promise<boolean | void>
  removeOverrideItem: (id: string) => Promise<boolean | void>
  mutateOverrideConfig: () => void
  onToggleOverride?: (id: string, active: boolean) => Promise<void>
}

const OverrideItem: React.FC<Props> = (props) => {
  const {
    info,
    isActive,
    addOverrideItem,
    removeOverrideItem,
    mutateOverrideConfig,
    updateOverrideItem,
    onToggleOverride
  } = props
  const { t } = useI18n()
  const [updating, setUpdating] = useState(false)
  const [openInfoEditor, setOpenInfoEditor] = useState(false)
  const [openFileEditor, setOpenFileEditor] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)

  const menuItems: ManagementCardMenuItem[] = useMemo(
    () => [
      {
        key: 'edit-info',
        label: t('override.editInfo'),
        icon: <SlidersHorizontal className="text-[14px] text-foreground/65" />,
        showDivider: false,
        color: 'default',
        className: ''
      },
      {
        key: 'edit-file',
        label: t('profiles.editContent'),
        icon: <FileCode2 className="text-[14px] text-foreground/65" />,
        showDivider: true,
        color: 'default',
        className: ''
      },
      {
        key: 'delete',
        label: t('common.delete'),
        icon: <Trash2 className="text-[14px]" />,
        showDivider: false,
        color: 'danger',
        className: 'text-danger'
      }
    ],
    [t]
  )

  const statusLabel = info.global
    ? t('override.status.global')
    : isActive
      ? t('override.status.enabled')
      : t('override.status.disabled')
  const statusClassName = info.global
    ? CARD_STYLES.MANAGEMENT_STATUS_PRIMARY
    : isActive
      ? CARD_STYLES.MANAGEMENT_STATUS_ENABLED
      : CARD_STYLES.MANAGEMENT_STATUS_INACTIVE

  const setLocalOverrideActive = async (active: boolean): Promise<boolean> => {
    if (!onToggleOverride || active === !!isActive) return true
    await onToggleOverride(info.id, !!isActive)
    return true
  }

  const setGlobalOverride = async (global: boolean): Promise<boolean> => {
    if (info.global === global) return true
    const success = await updateOverrideItem({ ...info, global })
    if (success === false) return false
    mutateOverrideConfig()
    return true
  }

  const onStatusAction = async (key: Key): Promise<void> => {
    try {
      setUpdating(true)
      switch (key) {
        case 'disabled': {
          if (!(await setGlobalOverride(false))) return
          await setLocalOverrideActive(false)
          break
        }
        case 'enabled': {
          if (!(await setGlobalOverride(false))) return
          await setLocalOverrideActive(true)
          break
        }
        case 'global': {
          await setGlobalOverride(true)
          break
        }
      }
    } catch (e) {
      notifyError(e)
    } finally {
      setUpdating(false)
    }
  }

  const onMenuAction = async (key: Key): Promise<void> => {
    switch (key) {
      case 'edit-info': {
        setOpenInfoEditor(true)
        break
      }
      case 'edit-file': {
        setOpenFileEditor(true)
        break
      }
      case 'delete': {
        setConfirmOpen(true)
        break
      }
    }
  }

  return (
    <SortableManagementCard
      id={info.id}
      title={info?.name}
      highlighted={Boolean(info.global || isActive)}
      loading={updating}
      releaseDelayMs={200}
      onPress={() => setOpenFileEditor(true)}
      showUpdateButton={info.type === 'remote'}
      updating={updating}
      updateHoverReveal
      onUpdate={async () => {
        setUpdating(true)
        try {
          await addOverrideItem(info)
        } catch (e) {
          notifyError(e)
        } finally {
          setUpdating(false)
        }
      }}
      menuItems={menuItems}
      onMenuAction={onMenuAction}
      headerExtra={
        info.type === 'remote' ? (
          <span
            className="shrink-0 whitespace-nowrap text-[11px] tabular-nums text-foreground/50"
            title={dayjs(info.updated).format('YYYY-MM-DD HH:mm:ss')}
          >
            {dayjs(info.updated).fromNow()}
          </span>
        ) : null
      }
      modals={
        <>
          {openFileEditor && (
            <EditFileModal
              id={info.id}
              language={info.ext === 'yaml' ? 'yaml' : 'javascript'}
              onRollbackSuccess={mutateOverrideConfig}
              onClose={() => setOpenFileEditor(false)}
            />
          )}
          {openInfoEditor && (
            <EditInfoModal
              item={info}
              onClose={() => setOpenInfoEditor(false)}
              updateOverrideItem={updateOverrideItem}
            />
          )}
          {confirmOpen && (
            <ConfirmModal
              onChange={setConfirmOpen}
              title={t('override.deleteTitle')}
              confirmText={t('settings.advanced.confirmDelete')}
              cancelText={t('common.cancel')}
              confirmColor="danger"
              onConfirm={() => {
                void removeOverrideItem(info.id).then((success) => {
                  if (success === false) return
                  mutateOverrideConfig()
                })
              }}
            />
          )}
        </>
      }
      footerContent={
        <div className={`w-full mt-2 ${CARD_STYLES.MANAGEMENT_FOOTER_ROW}`}>
          <div
            className="flex justify-start items-center gap-2"
            onClick={(e) => e.stopPropagation()}
          >
            <Dropdown placement="bottom-start" classNames={CARD_STYLES.GLASS_DROPDOWN}>
              <DropdownTrigger>
                <Button
                  size="sm"
                  radius="full"
                  variant={info.global || isActive ? 'solid' : 'bordered'}
                  className={`${CARD_STYLES.MANAGEMENT_STATUS_BUTTON} ${statusClassName}`}
                  isDisabled={updating}
                >
                  {statusLabel}
                </Button>
              </DropdownTrigger>
              <DropdownMenu
                variant="flat"
                classNames={CARD_STYLES.GLASS_DROPDOWN_MENU}
                itemClasses={CARD_STYLES.GLASS_DROPDOWN_ITEM}
                onAction={onStatusAction}
                selectedKeys={[info.global ? 'global' : isActive ? 'enabled' : 'disabled']}
              >
                <DropdownItem key="disabled">{t('override.disable')}</DropdownItem>
                <DropdownItem key="enabled">{t('override.enable')}</DropdownItem>
                <DropdownItem key="global">{t('override.setGlobal')}</DropdownItem>
              </DropdownMenu>
            </Dropdown>
          </div>
        </div>
      }
    />
  )
}

export default OverrideItem
