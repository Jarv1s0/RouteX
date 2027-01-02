import React from 'react'
import { ModalBody, Tooltip, Chip, Button } from '@heroui/react'
import { CirclePlus, Globe, Unlink } from 'lucide-react'
import { useAppConfigShallowSelector } from '@renderer/hooks/use-app-config'
import { useGroups } from '@renderer/hooks/use-groups'
import BaseModal from '@renderer/components/base/base-modal'
import DetailModalHeroHeader from '@renderer/components/base/detail-modal-hero-header'
import MihomoIcon from '@renderer/components/base/mihomo-icon'
import { useI18n } from '@renderer/i18n'
import { useProcessIcon } from '@renderer/hooks/use-process-icon'
import { useConnectionDuration } from '@renderer/hooks/use-connection-duration'
import { ConnectionMetadata } from './connection-metadata'
import { ConnectionChainPath } from './connection-chain-path'
import { DEFAULT_DELAY_THRESHOLDS } from '@shared/defaults/app'

interface Props {
  connection: ControllerConnectionDetail
  onClose: () => void
  onDisconnect?: (id: string) => void
  onCreateRule?: (connection: ControllerConnectionDetail) => void
}

const ConnectionDetailModal: React.FC<Props> = (props) => {
  const { connection, onClose, onDisconnect, onCreateRule } = props
  const { t } = useI18n()
  const delayThresholds = useAppConfigShallowSelector(
    (appConfig) => appConfig?.delayThresholds ?? DEFAULT_DELAY_THRESHOLDS
  )
  const { groups = [] } = useGroups()

  // 格式化 IP 和 端口
  const source = `${connection.metadata.sourceIP}:${connection.metadata.sourcePort}`
  const destination = connection.metadata.host
    ? `${connection.metadata.host}:${connection.metadata.destinationPort}`
    : `${connection.metadata.destinationIP}:${connection.metadata.destinationPort}`

  const processPath = connection.metadata.processPath
  const processName = connection.metadata.process || 'Unknown Process'
  const sniffSummary = connection.metadata.sniffHost
    ? t('connections.detail.sniffed')
    : connection.metadata.host
      ? t('connections.detail.domain')
      : 'IP'

  const { processIconUrl, useMihomoIcon } = useProcessIcon(connection.metadata.process, processPath)
  const duration = useConnectionDuration(connection.start, connection.completedAt)

  return (
    <BaseModal
      size="5xl"
      maxWidthPx={1400}
      classNames={{ base: 'max-h-[90vh]' }}
      contentClassName="overflow-hidden"
      onClose={onClose}
    >
      <DetailModalHeroHeader
        onClose={onClose}
        icon={
          useMihomoIcon ? (
            <MihomoIcon className="w-8 h-8 text-foreground/80" />
          ) : processIconUrl ? (
            <img src={processIconUrl} className="w-8 h-8 object-contain" alt="" />
          ) : (
            <div className="w-8 h-8 rounded-xl bg-primary/15 flex items-center justify-center">
              <Globe className="text-lg text-primary" />
            </div>
          )
        }
        title={
          <Tooltip
            content={processPath || 'Unknown Path'}
            placement="bottom-start"
            showArrow={true}
            classNames={{
              base: 'before:bg-default-200 after:bg-default-200 dark:before:bg-white/15 dark:after:bg-white/15',
              content:
                'bg-content1 dark:bg-[#1E232B] text-foreground/85 font-mono text-xs px-2 py-1 shadow-sm border border-default-200 dark:border-white/[0.09]'
            }}
          >
            <h2 className="text-xl font-bold text-foreground tracking-tight cursor-help w-fit leading-tight">
              {processName}
            </h2>
          </Tooltip>
        }
        badges={
          <>
            <Chip
              size="sm"
              variant="flat"
              color="primary"
              className="h-5.5 px-1.5 bg-primary/10 text-primary text-[11px] font-medium"
            >
              {connection.metadata.network.toUpperCase()} · {connection.metadata.type}
            </Chip>
            <span className="inline-flex items-center h-5.5 px-2 rounded-full bg-default-200/65 dark:bg-white/[0.08] text-foreground/85 font-mono text-[11px] font-medium tabular-nums">
              {duration}
            </span>
            {onCreateRule && (
              <Button
                size="sm"
                variant="flat"
                color="primary"
                className="h-5.5 min-w-0 rounded-full px-2.5 text-[11px] font-medium"
                startContent={<CirclePlus className="text-xs" />}
                onPress={() => onCreateRule(connection)}
              >
                {t('page.connections.createRule')}
              </Button>
            )}
            {onDisconnect && (
              <Button
                size="sm"
                variant="flat"
                color="danger"
                className="h-5.5 min-w-0 rounded-full px-2.5 text-[11px] font-medium"
                startContent={<Unlink className="text-xs" />}
                onPress={() => onDisconnect(connection.id)}
              >
                {t('connections.detail.disconnect')}
              </Button>
            )}
          </>
        }
      />

      <ModalBody className="p-0 flex flex-row items-stretch min-h-0 max-h-[calc(90vh-76px)] gap-0 bg-default-100/45 dark:bg-[#13161C]/90">
        {/* 左侧：详细信息 */}
        <ConnectionMetadata
          connection={connection}
          sniffSummary={sniffSummary}
          source={source}
          destination={destination}
        />

        {/* 右侧：可视化代理链 */}
        <ConnectionChainPath
          connection={connection}
          groups={groups}
          delayThresholds={delayThresholds}
        />
      </ModalBody>
    </BaseModal>
  )
}

export default ConnectionDetailModal
