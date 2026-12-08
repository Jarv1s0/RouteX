import { Button, Card, CardBody } from '@heroui/react'
import { IoMdRefresh } from 'react-icons/io'
import { CgLoadbarDoc } from 'react-icons/cg'
import { LuFilePenLine } from 'react-icons/lu'
import dayjs from 'dayjs'
import relativeTime from 'dayjs/plugin/relativeTime'
import React from 'react'
import { calcPercent, calcTraffic } from '@renderer/utils/calc'
import { useI18n } from '@renderer/i18n'
import { CARD_STYLES } from '@renderer/utils/card-styles'
import TrafficProgress from '@renderer/components/base/traffic-progress'

dayjs.extend(relativeTime)

interface Props {
  provider: ControllerProxyProviderDetail
  index: number
  updating: boolean
  onUpdate: () => void
  onView: () => void
}

const ProxyProviderItem: React.FC<Props> = ({ provider, index, updating, onUpdate, onView }) => {
  const { t } = useI18n()
  const sub = provider.subscriptionInfo
  const usage = sub ? sub.Upload + sub.Download : 0

  return (
    <div className="w-full">
      <Card
        shadow="none"
        radius="lg"
        className={`group ${CARD_STYLES.MANAGEMENT_CARD} ${CARD_STYLES.MANAGEMENT_NEUTRAL}`}
      >
        <CardBody className="w-full py-2.5 px-4 flex flex-col gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-6 shrink-0 text-right text-xs font-mono tabular-nums text-foreground/65">
              {index + 1}.
            </span>
            <span className="inline-flex shrink-0 items-center rounded-full border border-default-200/80 bg-default-100/70 px-2.5 py-0.5 text-[11px] font-medium tracking-tight text-foreground/80 dark:border-white/10 dark:bg-white/[0.06]">
              {provider.vehicleType}
            </span>
            <div className="flex items-baseline gap-1.5 min-w-0 flex-1">
              <span className="truncate text-sm font-semibold text-foreground" title={provider.name}>
                {provider.name}
              </span>
              <span className="shrink-0 rounded-md bg-primary/10 dark:bg-primary/15 px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-primary">
                {provider.proxies?.length || 0}
              </span>
            </div>
            <div className="ml-auto flex items-center gap-2 shrink-0">
              {provider.updatedAt && (
                <span className="hidden sm:inline-block text-xs text-foreground/65 tabular-nums whitespace-nowrap">
                  {dayjs(provider.updatedAt).fromNow()}
                </span>
              )}
              <div
                className={`flex items-center gap-1 transition-opacity ${
                  updating
                    ? 'opacity-100'
                    : 'opacity-55 group-hover:opacity-100 focus-within:opacity-100'
                }`}
              >
                <Button
                  isIconOnly
                  variant="light"
                  title={provider.vehicleType === 'File' ? t('common.edit') : t('common.view')}
                  aria-label={provider.vehicleType === 'File' ? t('common.edit') : t('common.view')}
                  size="sm"
                  onPress={onView}
                  className="min-w-8 w-8 h-8 rounded-full text-foreground/65 hover:text-foreground"
                >
                  {provider.vehicleType === 'File' ? (
                    <LuFilePenLine className="text-base" />
                  ) : (
                    <CgLoadbarDoc className="text-base" />
                  )}
                </Button>
                <Button
                  isIconOnly
                  variant="light"
                  title={t('common.update')}
                  aria-label={t('common.update')}
                  size="sm"
                  isDisabled={updating}
                  onPress={onUpdate}
                  className="min-w-8 w-8 h-8 rounded-full text-foreground/65 hover:text-primary"
                >
                  <IoMdRefresh
                    className={`text-base ${updating ? 'animate-spin text-primary' : ''}`}
                  />
                </Button>
              </div>
            </div>
          </div>
          {sub && (
            <div className="flex flex-col gap-1.5 pl-8">
              <div className="flex items-center justify-between gap-2 text-xs font-mono tabular-nums text-foreground/75">
                <span>
                  {calcTraffic(usage)} / {calcTraffic(sub.Total)}
                </span>
                {sub.Expire > 0 && (
                  <span className="text-foreground/65">
                    {dayjs.unix(sub.Expire).format('YYYY-MM-DD')}
                  </span>
                )}
              </div>
              <TrafficProgress value={calcPercent(sub.Upload, sub.Download, sub.Total)} />
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  )
}

export default ProxyProviderItem
