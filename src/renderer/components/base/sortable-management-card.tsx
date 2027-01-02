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
import { useSortableCard } from '@renderer/hooks/use-sortable-card'
import { useI18n } from '@renderer/i18n'
import { CARD_STYLES } from '@renderer/utils/card-styles'
import { EllipsisVertical, RefreshCw } from 'lucide-react'
import React, { type Key, type ReactNode } from 'react'

export interface ManagementCardMenuItem {
  key: string
  label: string
  icon?: ReactNode
  showDivider: boolean
  color: 'default' | 'danger' | 'warning'
  className: string
}

interface SortableManagementCardProps {
  id: string
  title?: string
  highlighted: boolean
  loading?: boolean
  pressDisabled?: boolean
  releaseDelayMs?: number
  onPress?: () => void
  showUpdateButton?: boolean
  updating?: boolean
  updateDisabled?: boolean
  updateHoverReveal?: boolean
  onUpdate?: () => Promise<void> | void
  menuItems: ManagementCardMenuItem[]
  onMenuAction: (key: Key) => Promise<void> | void
  modals?: ReactNode
  headerExtra?: ReactNode
  bodyContent?: ReactNode
  footerContent: ReactNode
}

const SortableManagementCard: React.FC<SortableManagementCardProps> = ({
  id,
  title,
  highlighted,
  loading = false,
  pressDisabled = false,
  releaseDelayMs,
  onPress,
  showUpdateButton = false,
  updating = false,
  updateDisabled = false,
  updateHoverReveal = false,
  onUpdate,
  menuItems,
  onMenuAction,
  modals,
  headerExtra,
  bodyContent,
  footerContent
}) => {
  const { t } = useI18n()
  const { attributes, listeners, setNodeRef, wrapperStyle, suppressPress } = useSortableCard({
    id,
    releaseDelayMs
  })

  return (
    <div className="grid col-span-1" style={wrapperStyle}>
      {modals}
      <Card
        as="div"
        fullWidth
        isPressable
        disableRipple
        onPress={() => {
          if (suppressPress || pressDisabled) return
          onPress?.()
        }}
        className={`
          group
          ${CARD_STYLES.MANAGEMENT_CARD}
          ${highlighted ? CARD_STYLES.MANAGEMENT_PRIMARY : CARD_STYLES.MANAGEMENT_NEUTRAL}
        `}
      >
        {loading && (
          <div className="absolute inset-0 z-10 flex items-center justify-center rounded-2xl bg-background/60">
            <Spinner size="sm" />
          </div>
        )}
        <div ref={setNodeRef} {...attributes} {...listeners} className="w-full h-full">
          <CardBody className="pt-2.5 pb-1 px-3 overflow-hidden">
            <div className="flex min-h-[28px] items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                <h3 title={title} className={CARD_STYLES.MANAGEMENT_TITLE}>
                  {title}
                </h3>
              </div>
              <div
                className="flex shrink-0 items-center gap-1"
                onClick={(e) => e.stopPropagation()}
              >
                {headerExtra}
                {showUpdateButton && (
                  <Button
                    isIconOnly
                    size="sm"
                    variant="light"
                    color="default"
                    aria-label={t('common.update')}
                    title={t('common.update')}
                    className={
                      updateHoverReveal
                        ? `${CARD_STYLES.MANAGEMENT_ACTION_BUTTON} transition-opacity ${
                            updating ? 'opacity-100' : 'opacity-45 group-hover:opacity-100'
                          }`
                        : CARD_STYLES.MANAGEMENT_ACTION_BUTTON
                    }
                    isDisabled={updateDisabled || updating}
                    onPress={() => {
                      void onUpdate?.()
                    }}
                  >
                    <RefreshCw
                      className={`${CARD_STYLES.MANAGEMENT_ACTION_ICON} ${updating ? 'animate-spin' : ''}`}
                    />
                  </Button>
                )}

                <Dropdown placement="bottom-end" classNames={CARD_STYLES.GLASS_DROPDOWN}>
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
                  <DropdownMenu
                    variant="flat"
                    classNames={CARD_STYLES.GLASS_DROPDOWN_MENU}
                    itemClasses={CARD_STYLES.GLASS_DROPDOWN_ITEM}
                    onAction={(key) => void onMenuAction(key)}
                  >
                    {menuItems.map((item) => (
                      <DropdownItem
                        showDivider={item.showDivider}
                        key={item.key}
                        color={item.color}
                        startContent={item.icon}
                        className={item.className}
                      >
                        {item.label}
                      </DropdownItem>
                    ))}
                  </DropdownMenu>
                </Dropdown>
              </div>
            </div>
            {bodyContent}
          </CardBody>
          <CardFooter className="pt-0 pb-2.5 px-3">{footerContent}</CardFooter>
        </div>
      </Card>
    </div>
  )
}

export default SortableManagementCard
