import { Button, Dropdown, DropdownItem, DropdownMenu, DropdownTrigger } from '@heroui/react'
import SortableManagementCard, {
  type ManagementCardMenuItem
} from '@renderer/components/base/sortable-management-card'
import dayjs from '@renderer/utils/dayjs'
import { Key, useEffect, useMemo, useState } from 'react'
import EditInfoModal from './edit-info-modal'
import EditFileModal from './edit-file-modal'
import { openFile } from '@renderer/api/file'
import { canRollbackOverride, rollbackOverride } from '@renderer/api/override'
import ConfirmModal from '../base/base-confirm'
import ExecLogModal from './exec-log-modal'
import { CARD_STYLES } from '@renderer/utils/card-styles'
import { notifyError } from '@renderer/utils/notify'
import { useI18n } from '@renderer/i18n'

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
  const [openLog, setOpenLog] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [rollbackAvailable, setRollbackAvailable] = useState(false)
  const [rollingBack, setRollingBack] = useState(false)

  const menuItems: ManagementCardMenuItem[] = useMemo(() => {
    const list: ManagementCardMenuItem[] = [
      {
        key: 'edit-info',
        label: t('override.editInfo'),
        showDivider: false,
        color: 'default',
        className: ''
      },
      {
        key: 'edit-file',
        label: t('override.editContent'),
        showDivider: false,
        color: 'default',
        className: ''
      },
      {
        key: 'open-file',
        label: t('override.openExternal'),
        showDivider: false,
        color: 'default',
        className: ''
      },
      {
        key: 'exec-log',
        label: t('override.execLog'),
        showDivider: true,
        color: 'default',
        className: ''
      },
      {
        key: 'rollback',
        label: t('override.rollback'),
        showDivider: true,
        color: 'warning',
        className: 'text-warning'
      },
      {
        key: 'delete',
        label: t('common.delete'),
        showDivider: false,
        color: 'danger',
        className: 'text-danger'
      }
    ]
    if (info.ext === 'yaml') {
      const execLogIndex = list.findIndex((i) => i.key === 'exec-log')
      if (execLogIndex !== -1) list.splice(execLogIndex, 1)
    }
    if (!rollbackAvailable) {
      const rollbackIndex = list.findIndex((item) => item.key === 'rollback')
      if (rollbackIndex !== -1) list.splice(rollbackIndex, 1)
    }
    return list
  }, [info.ext, rollbackAvailable, t])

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
      case 'open-file': {
        openFile('override', info.id, info.ext)
        break
      }
      case 'exec-log': {
        setOpenLog(true)
        break
      }
      case 'rollback': {
        try {
          setRollingBack(true)
          await rollbackOverride(info.id, info.ext)
          mutateOverrideConfig()
          setRollbackAvailable(await canRollbackOverride(info.id, info.ext))
        } catch (e) {
          notifyError(e)
        } finally {
          setRollingBack(false)
        }
        break
      }
      case 'delete': {
        setConfirmOpen(true)
        break
      }
    }
  }

  useEffect(() => {
    let mounted = true

    const syncRollbackState = async (): Promise<void> => {
      try {
        const available = await canRollbackOverride(info.id, info.ext)
        if (mounted) {
          setRollbackAvailable(available)
        }
      } catch {
        if (mounted) {
          setRollbackAvailable(false)
        }
      }
    }

    syncRollbackState()

    return (): void => {
      mounted = false
    }
  }, [info.ext, info.id, openFileEditor])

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
      updateDisabled={rollingBack}
      onUpdate={async () => {
        setUpdating(true)
        try {
          const success = await addOverrideItem(info)
          if (success) {
            setRollbackAvailable(await canRollbackOverride(info.id, info.ext))
          }
        } catch (e) {
          notifyError(e)
        } finally {
          setUpdating(false)
        }
      }}
      menuItems={menuItems}
      onMenuAction={onMenuAction}
      modals={
        <>
          {openFileEditor && (
            <EditFileModal
              id={info.id}
              language={info.ext === 'yaml' ? 'yaml' : 'javascript'}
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
          {openLog && <ExecLogModal id={info.id} onClose={() => setOpenLog(false)} />}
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
                  isDisabled={updating || rollingBack}
                >
                  {statusLabel}
                </Button>
              </DropdownTrigger>
              <DropdownMenu
                onAction={onStatusAction}
                selectedKeys={[info.global ? 'global' : isActive ? 'enabled' : 'disabled']}
              >
                <DropdownItem key="disabled">{t('override.disable')}</DropdownItem>
                <DropdownItem key="enabled">{t('override.enable')}</DropdownItem>
                <DropdownItem key="global">{t('override.setGlobal')}</DropdownItem>
              </DropdownMenu>
            </Dropdown>
          </div>
          {info.type === 'remote' && (
            <div className="flex justify-end">
              <small>{dayjs(info.updated).fromNow()}</small>
            </div>
          )}
        </div>
      }
    />
  )
}

export default OverrideItem
