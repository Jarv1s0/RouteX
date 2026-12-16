import { notifyError } from '@renderer/utils/notify'
import {
  Button,
  Card,
  CardBody,
  CardFooter,
  Dropdown,
  DropdownItem,
  DropdownMenu,
  DropdownTrigger,
  Spinner
} from '@heroui/react'
import TrafficProgress from '@renderer/components/base/traffic-progress'
import { calcPercent, calcTraffic } from '@renderer/utils/calc'
import { EllipsisVertical, RefreshCw } from 'lucide-react'
import dayjs from 'dayjs'
import relativeTime from 'dayjs/plugin/relativeTime'
import React, { Key, useEffect, useMemo, useRef, useState } from 'react'
import EditFileModal from './edit-file-modal'
import EditInfoModal from './edit-info-modal'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { openFile } from '@renderer/api/file'
import { useAppConfig } from '@renderer/hooks/use-app-config'
import { CARD_STYLES } from '@renderer/utils/card-styles'
import ConfirmModal from '../base/base-confirm'
import { useI18n } from '@renderer/i18n'

dayjs.extend(relativeTime)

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

interface MenuItem {
  key: string
  label: string
  showDivider: boolean
  color: 'default' | 'danger'
  className: string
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
  const {
    attributes,
    listeners,
    setNodeRef,
    transform: tf,
    transition,
    isDragging
  } = useSortable({
    id: info.id
  })
  const transform = tf ? { x: tf.x, y: tf.y, scaleX: 1, scaleY: 1 } : null
  const [disableSelect, setDisableSelect] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const disableActionDisabled = switching || (isEnabled && !canDisable)
  const dragReleaseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const wasDraggingRef = useRef(false)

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

  const menuItems: MenuItem[] = useMemo(() => {
    const list = [
      {
        key: 'edit-info',
        label: t('profiles.editInfo'),
        showDivider: false,
        color: 'default',
        className: ''
      } as MenuItem,
      {
        key: 'edit-file',
        label: t('profiles.editContent'),
        showDivider: false,
        color: 'default',
        className: ''
      } as MenuItem,
      {
        key: 'open-file',
        label: t('profiles.openExternal'),
        showDivider: true,
        color: 'default',
        className: ''
      } as MenuItem,
      {
        key: 'delete',
        label: t('common.delete'),
        showDivider: false,
        color: 'danger',
        className: 'text-danger'
      } as MenuItem
    ]
    if (info.home) {
      list.unshift({
        key: 'home',
        label: t('profiles.home'),
        showDivider: false,
        color: 'default',
        className: ''
      } as MenuItem)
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

  useEffect(() => {
    if (dragReleaseTimerRef.current) {
      clearTimeout(dragReleaseTimerRef.current)
      dragReleaseTimerRef.current = null
    }

    if (isDragging) {
      wasDraggingRef.current = true
      setDisableSelect(true)
      return
    }

    if (wasDraggingRef.current) {
      dragReleaseTimerRef.current = setTimeout(() => {
        setDisableSelect(false)
        dragReleaseTimerRef.current = null
      }, 100)
      wasDraggingRef.current = false
    }

    return () => {
      if (dragReleaseTimerRef.current) {
        clearTimeout(dragReleaseTimerRef.current)
        dragReleaseTimerRef.current = null
      }
    }
  }, [isDragging])

  return (
    <div
      className="grid col-span-1"
      style={{
        position: 'relative',
        transform: CSS.Transform.toString(transform),
        transition,
        zIndex: isDragging ? 'calc(infinity)' : undefined
      }}
    >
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
      <Card
        as="div"
        fullWidth
        isPressable
        disableRipple
        onPress={() => {
          if (disableSelect || switching) return
          setSelecting(true)
          onClick().finally(() => {
            setSelecting(false)
          })
        }}
        className={`
          group
          ${CARD_STYLES.MANAGEMENT_CARD}
          ${isCurrent ? CARD_STYLES.MANAGEMENT_PRIMARY : CARD_STYLES.MANAGEMENT_NEUTRAL}
        `}
      >
        {selecting && (
          <div className="absolute inset-0 z-10 flex items-center justify-center rounded-2xl bg-background/60">
            <Spinner size="sm" />
          </div>
        )}
        <div ref={setNodeRef} {...attributes} {...listeners} className="w-full h-full">
          <CardBody className="pt-2.5 pb-1 px-3 overflow-hidden">
            <div className="flex min-h-[28px] items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <h3 title={info?.name} className={CARD_STYLES.MANAGEMENT_TITLE}>
                  {info?.name}
                </h3>
              </div>
              <div
                className="flex shrink-0 items-center gap-1.5"
                onClick={(e) => e.stopPropagation()}
              >
                {info.type === 'remote' && (
                  <Button
                    isIconOnly
                    size="sm"
                    variant="light"
                    color="default"
                    aria-label={t('common.update')}
                    title={t('common.update')}
                    className={`${CARD_STYLES.MANAGEMENT_ACTION_BUTTON} transition-opacity ${
                      updating ? 'opacity-100' : 'opacity-45 group-hover:opacity-100'
                    }`}
                    isDisabled={updating}
                    onPress={async () => {
                      setUpdating(true)
                      try {
                        await addProfileItem(info)
                      } catch (error) {
                        notifyError(error)
                      } finally {
                        setUpdating(false)
                      }
                    }}
                  >
                    <RefreshCw
                      className={`${CARD_STYLES.MANAGEMENT_ACTION_ICON} ${updating ? 'animate-spin' : ''}`}
                    />
                  </Button>
                )}

                <Dropdown classNames={CARD_STYLES.GLASS_DROPDOWN}>
                  <DropdownTrigger>
                    <Button
                      isIconOnly
                      size="sm"
                      variant="light"
                      color="default"
                      aria-label={t('common.manage')}
                      className={CARD_STYLES.MANAGEMENT_ACTION_BUTTON}
                    >
                      <EllipsisVertical className={CARD_STYLES.MANAGEMENT_ACTION_ICON} />
                    </Button>
                  </DropdownTrigger>
                  <DropdownMenu onAction={onMenuAction}>
                    {menuItems.map((item) => (
                      <DropdownItem
                        showDivider={item.showDivider}
                        key={item.key}
                        color={item.color}
                        className={item.className}
                      >
                        {item.label}
                      </DropdownItem>
                    ))}
                  </DropdownMenu>
                </Dropdown>
              </div>
            </div>
            {info.type === 'remote' && extra && (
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
            )}
          </CardBody>
          <CardFooter className="pt-0 pb-2.5 px-3">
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
          </CardFooter>
        </div>
      </Card>
    </div>
  )
}

export default ProfileItem
