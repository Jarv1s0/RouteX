import { notifyError } from '@renderer/utils/notify'
import { Button, Dropdown, DropdownItem, DropdownMenu, DropdownTrigger } from '@heroui/react'
import TrafficProgress from '@renderer/components/base/traffic-progress'
import SortableManagementCard, {
  type ManagementCardMenuItem
} from '@renderer/components/base/sortable-management-card'
import { calcPercent, calcTraffic } from '@renderer/utils/calc'
import dayjs from '@renderer/utils/dayjs'
import React, { Key, useMemo, useState } from 'react'
import EditFileModal from './edit-file-modal'
import EditInfoModal from './edit-info-modal'
import { openFile } from '@renderer/api/file'
import { useAppConfig } from '@renderer/hooks/use-app-config'
import { CARD_STYLES } from '@renderer/utils/card-styles'
import ConfirmModal from '../base/base-confirm'
import { useI18n } from '@renderer/i18n'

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
  const { appConfig, patchAppConfig } = useAppConfig()
  const { profileDisplayDate = 'expire' } = appConfig || {}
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
        showDivider: false,
        color: 'default',
        className: ''
      },
      {
        key: 'edit-file',
        label: t('profiles.editContent'),
        showDivider: false,
        color: 'default',
        className: ''
      },
      {
        key: 'open-file',
        label: t('profiles.openExternal'),
        showDivider: true,
        color: 'default',
        className: ''
      },
      {
        key: 'delete',
        label: t('common.delete'),
        showDivider: false,
        color: 'danger',
        className: 'text-danger'
      }
    ]
    if (info.home) {
      list.unshift({
        key: 'home',
        label: t('profiles.home'),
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
      case 'open-file': {
        openFile('profile', info.id)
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
      bodyContent={
        info.type === 'remote' && extra ? (
          <div className={`mt-2 flex justify-between ${CARD_STYLES.MANAGEMENT_META_TEXT}`}>
            <small>{`${calcTraffic(usage)}/${calcTraffic(total)}`}</small>
            {profileDisplayDate === 'expire' ? (
              <Button
                size="sm"
                variant="light"
                className={CARD_STYLES.MANAGEMENT_META_BUTTON}
                onPress={async () => {
                  try {
                    await patchAppConfig({ profileDisplayDate: 'update' })
                  } catch (error) {
                    notifyError(error)
                  }
                }}
              >
                {extra.expire
                  ? dayjs.unix(extra.expire).format('YYYY-MM-DD')
                  : t('profiles.longTermValid')}
              </Button>
            ) : (
              <Button
                size="sm"
                variant="light"
                className={CARD_STYLES.MANAGEMENT_META_BUTTON}
                onPress={async () => {
                  try {
                    await patchAppConfig({ profileDisplayDate: 'expire' })
                  } catch (error) {
                    notifyError(error)
                  }
                }}
              >
                {dayjs(info.updated).fromNow()}
              </Button>
            )}
          </div>
        ) : null
      }
      footerContent={
        <div className="mt-2 flex w-full flex-col gap-2">
          <div
            className={CARD_STYLES.MANAGEMENT_FOOTER_ROW}
            onClick={(e) => e.stopPropagation()}
          >
            {statusControl}
            {info.type === 'remote' && !extra && (
              <small className="text-xs text-foreground/70">{dayjs(info.updated).fromNow()}</small>
            )}
          </div>
          {extra && (
            <TrafficProgress
              value={calcPercent(extra?.upload, extra?.download, extra?.total)}
              isActive={isEnabled}
            />
          )}
        </div>
      }
    />
  )
}

export default ProfileItem
