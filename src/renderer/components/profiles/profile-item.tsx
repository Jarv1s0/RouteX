import { notifyError } from '@renderer/utils/notify'
import { Button, Dropdown, DropdownItem, DropdownMenu, DropdownTrigger } from '@heroui/react'
import SortableManagementCard, {
  type ManagementCardMenuItem
} from '@renderer/components/base/sortable-management-card'
import { calcTraffic } from '@renderer/utils/calc'
import dayjs from '@renderer/utils/dayjs'
import React, { Key, useMemo, useState } from 'react'
import EditFileModal from './edit-file-modal'
import EditInfoModal from './edit-info-modal'
import { CARD_STYLES } from '@renderer/utils/card-styles'
import ConfirmModal from '../base/base-confirm'
import { useI18n } from '@renderer/i18n'
import { FileCode2, Home, SlidersHorizontal, Trash2 } from 'lucide-react'

interface Props {
  info: ProfileItem
  isCurrent: boolean
  addProfileItem: (item: Partial<ProfileItem>) => Promise<boolean | void>
  updateProfileItem: (item: ProfileItem) => Promise<boolean | void>
  removeProfileItem: (id: string) => Promise<boolean | void>
  mutateProfileConfig: () => void
  onClick: () => Promise<void>
  onSetPrimary: () => Promise<void>
  onToggleEnabled: (nextEnabled: boolean) => Promise<void>
  switching: boolean
  isEnabled: boolean
  canDisable: boolean
}

const ProfileItem: React.FC<Props> = (props) => {
  const {
    info,
    addProfileItem,
    removeProfileItem,
    mutateProfileConfig,
    updateProfileItem,
    onClick,
    onSetPrimary,
    isCurrent,
    switching,
    onToggleEnabled,
    isEnabled,
    canDisable
  } = props
  const { t } = useI18n()
  const extra = info?.extra
  const usage = (extra?.upload ?? 0) + (extra?.download ?? 0)
  const total = extra?.total ?? 0
  const expireShortText = extra
    ? extra.expire
      ? dayjs.unix(extra.expire).format('YY/MM/DD')
      : t('profiles.longTermValid')
    : null
  const expireFullText = extra
    ? extra.expire
      ? dayjs.unix(extra.expire).format('YYYY-MM-DD')
      : t('profiles.longTermValid')
    : null
  const updatedText = dayjs(info.updated).fromNow()
  const [updating, setUpdating] = useState(false)
  const [selecting, setSelecting] = useState(false)
  const [openInfoEditor, setOpenInfoEditor] = useState(false)
  const [openFileEditor, setOpenFileEditor] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const disableActionDisabled = switching || (isEnabled && !canDisable)

  const statusLabel = isCurrent
    ? t('profiles.status.primary')
    : isEnabled
      ? t('profiles.status.enabled')
      : t('profiles.status.disabled')
  const statusClassName = isCurrent
    ? CARD_STYLES.MANAGEMENT_STATUS_PRIMARY
    : isEnabled
      ? CARD_STYLES.MANAGEMENT_STATUS_ENABLED
      : CARD_STYLES.MANAGEMENT_STATUS_INACTIVE

  const menuItems: ManagementCardMenuItem[] = useMemo(() => {
    const list: ManagementCardMenuItem[] = [
      {
        key: 'edit-info',
        label: t('profiles.editInfo'),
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
    ]
    if (info.home) {
      list.unshift({
        key: 'home',
        label: t('profiles.home'),
        icon: <Home className="text-[14px] text-foreground/65" />,
        showDivider: false,
        color: 'default',
        className: ''
      })
    }

    return list
  }, [info, t])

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
      case 'home': {
        open(info.home)
        break
      }
    }
  }

  const onStatusAction = async (key: Key): Promise<void> => {
    setSelecting(true)
    try {
      switch (key) {
        case 'primary': {
          await onSetPrimary()
          break
        }
        case 'enabled': {
          await onToggleEnabled(true)
          break
        }
        case 'disabled': {
          await onToggleEnabled(false)
          break
        }
      }
    } finally {
      setSelecting(false)
    }
  }

  const statusControl = (
    <Dropdown placement="bottom-start" classNames={CARD_STYLES.GLASS_DROPDOWN}>
      <DropdownTrigger>
        <Button
          size="sm"
          radius="full"
          variant={isCurrent || isEnabled ? 'solid' : 'bordered'}
          className={`${CARD_STYLES.MANAGEMENT_STATUS_BUTTON} ${statusClassName}`}
          isDisabled={switching}
        >
          {statusLabel}
        </Button>
      </DropdownTrigger>
      <DropdownMenu
        variant="flat"
        classNames={CARD_STYLES.GLASS_DROPDOWN_MENU}
        itemClasses={CARD_STYLES.GLASS_DROPDOWN_ITEM}
        onAction={(key) => void onStatusAction(key)}
        selectedKeys={[isCurrent ? 'primary' : isEnabled ? 'enabled' : 'disabled']}
        disabledKeys={[
          ...(isCurrent ? ['primary'] : []),
          ...(isEnabled ? ['enabled'] : []),
          ...(!isEnabled ? ['disabled'] : []),
          ...(disableActionDisabled ? ['disabled'] : [])
        ]}
      >
        <DropdownItem key="primary">{t('profiles.setPrimary')}</DropdownItem>
        <DropdownItem key="enabled">{t('profiles.enableMerge')}</DropdownItem>
        <DropdownItem
          key="disabled"
          description={disableActionDisabled ? t('profiles.keepOneEnabled') : undefined}
        >
          {t('profiles.disableMerge')}
        </DropdownItem>
      </DropdownMenu>
    </Dropdown>
  )

  return (
    <SortableManagementCard
      id={info.id}
      title={info?.name}
      highlighted={isCurrent}
      loading={selecting}
      pressDisabled={switching}
      releaseDelayMs={100}
      onPress={() => {
        setSelecting(true)
        onClick().finally(() => {
          setSelecting(false)
        })
      }}
      showUpdateButton={info.type === 'remote'}
      updating={updating}
      updateHoverReveal
      onUpdate={async () => {
        setUpdating(true)
        try {
          await addProfileItem(info)
        } catch (error) {
          notifyError(error)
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
              isRemote={info.type === 'remote'}
              onClose={() => setOpenFileEditor(false)}
            />
          )}
          {openInfoEditor && (
            <EditInfoModal
              item={info}
              onClose={() => setOpenInfoEditor(false)}
              updateProfileItem={updateProfileItem}
            />
          )}
          {confirmOpen && (
            <ConfirmModal
              onChange={setConfirmOpen}
              title={t('settings.advanced.confirmResetTitle')}
              confirmText={t('settings.advanced.confirmDelete')}
              cancelText={t('common.cancel')}
              confirmColor="danger"
              onConfirm={() => {
                removeProfileItem(info.id)
                mutateProfileConfig()
              }}
            />
          )}
        </>
      }
      headerExtra={
        info.type === 'remote' ? (
          <span
            className="shrink-0 whitespace-nowrap text-[11px] tabular-nums text-foreground/50"
            title={dayjs(info.updated).format('YYYY-MM-DD HH:mm:ss')}
          >
            {updatedText}
          </span>
        ) : null
      }
      bodyContent={null}
      footerContent={
        <div
          className={`mt-2 w-full ${CARD_STYLES.MANAGEMENT_FOOTER_ROW} gap-2`}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="shrink-0">{statusControl}</div>
          {info.type === 'remote' && extra && (
            <div
              className="flex min-w-0 items-center justify-end gap-1.5 text-[11px] tabular-nums text-foreground/65"
              title={`${calcTraffic(usage)}/${calcTraffic(total)} · ${expireFullText}`}
            >
              <span className="truncate font-mono">
                {`${calcTraffic(usage)}/${calcTraffic(total)}`}
              </span>
              <span aria-hidden="true" className="text-foreground/30">
                ·
              </span>
              <span className="shrink-0">{expireShortText}</span>
            </div>
          )}
        </div>
      }
    />
  )
}

export default ProfileItem
