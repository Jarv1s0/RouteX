import React, { useEffect, useState, useCallback } from 'react'
import { ModalBody, Button, Spinner, Card, CardBody, Chip } from '@heroui/react'
import { serviceStatus, testServiceConnection } from '@renderer/api/service'
import BaseModal, { BaseModalHeader } from '@renderer/components/base/base-modal'
import SecondaryModalFooter from '@renderer/components/base/secondary-modal-footer'
import { useI18n } from '@renderer/i18n'
import { CARD_STYLES } from '@renderer/utils/card-styles'
import { notifyError } from '@renderer/utils/notify'

interface Props {
  onChange: (open: boolean) => void
  onInit: () => Promise<void>
  onInstall: () => Promise<void>
  onUninstall: () => Promise<void>
  onStart: () => Promise<void>
  onRestart: () => Promise<void>
  onStop: () => Promise<void>
}

type ServiceStatusType = 'running' | 'stopped' | 'not-installed' | 'unknown' | 'need-init'
type ConnectionStatusType = 'connected' | 'disconnected' | 'checking' | 'unknown'

const ServiceModal: React.FC<Props> = (props) => {
  const { t } = useI18n()
  const { onChange, onInit, onInstall, onUninstall, onStart, onStop, onRestart } = props
  const [loading, setLoading] = useState(false)
  const [status, setStatus] = useState<ServiceStatusType | null>(null)
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatusType>('checking')

  const checkServiceConnection = useCallback(async (): Promise<void> => {
    if (status === 'running') {
      try {
        setConnectionStatus('checking')
        const connected = await testServiceConnection()
        setConnectionStatus(connected ? 'connected' : 'disconnected')
      } catch {
        setConnectionStatus('disconnected')
      }
    } else {
      setConnectionStatus('disconnected')
    }
  }, [status])

  useEffect(() => {
    const checkStatus = async (): Promise<void> => {
      try {
        const result = await serviceStatus()
        setStatus(result)
      } catch {
        setStatus('not-installed')
      }
    }
    checkStatus()
  }, [])

  useEffect(() => {
    checkServiceConnection()
  }, [status, checkServiceConnection])

  const handleAction = async (
    action: () => Promise<void>,
    isStartAction = false
  ): Promise<void> => {
    setLoading(true)
    try {
      await action()

      await new Promise((resolve) => setTimeout(resolve, 500))

      let result = await serviceStatus()

      if (isStartAction) {
        let retries = 5
        while (retries > 0 && result === 'stopped') {
          await new Promise((resolve) => setTimeout(resolve, 1000))
          result = await serviceStatus()
          retries--
        }
      }

      setStatus(result)
      await checkServiceConnection()
    } catch (e) {
      const errorMsg = String(e)
      if (errorMsg.includes('用户取消操作') || errorMsg.includes('UserCancelledError')) {
        const result = await serviceStatus()
        setStatus(result)
        await checkServiceConnection()
        return
      }
      notifyError(e)
    } finally {
      setLoading(false)
    }
  }

  const getStatusText = (): string => {
    if (status === null) return t('mihomo.permission.checking')
    switch (status) {
      case 'running':
        return t('mihomo.service.running')
      case 'stopped':
        return t('mihomo.service.stopped')
      case 'not-installed':
        return t('mihomo.service.notInstalled')
      case 'need-init':
        return t('mihomo.service.needInit')
      default:
        return t('mihomo.service.unknownStatus')
    }
  }

  const getConnectionStatusText = (): string => {
    switch (connectionStatus) {
      case 'connected':
        return t('mihomo.service.connected')
      case 'disconnected':
        return t('mihomo.service.disconnected')
      case 'checking':
        return t('mihomo.service.checking')
      default:
        return t('common.unknown')
    }
  }

  return (
    <BaseModal
      onClose={() => onChange(false)}
      size="5xl"
      maxWidthPx={540}
      classNames={{ base: 'max-w-none w-full' }}
    >
      <BaseModalHeader title={t('mihomo.service.title')} onClose={() => onChange(false)} />
      <ModalBody className="px-6 pt-1 pb-2">
          <div className="space-y-4">
            <Card shadow="none" className={CARD_STYLES.MODAL_ITEM_CARD}>
              <CardBody className="py-4">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium">{t('mihomo.service.serviceStatus')}</span>
                  </div>
                  {status === null ? (
                    <Chip
                      color="default"
                      variant="flat"
                      size="sm"
                      startContent={<Spinner size="sm" color="current" />}
                    >
                      {t('mihomo.permission.checkingDots')}
                    </Chip>
                  ) : (
                    <Chip
                      color={
                        status === 'running'
                          ? 'success'
                          : status === 'stopped'
                            ? 'warning'
                            : status === 'not-installed'
                              ? 'danger'
                              : status === 'need-init'
                                ? 'warning'
                                : 'default'
                      }
                      variant="flat"
                      size="sm"
                    >
                      {getStatusText()}
                    </Chip>
                  )}
                </div>

                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium">
                      {t('mihomo.service.connectionStatus')}
                    </span>
                  </div>
                  {connectionStatus === 'checking' ? (
                    <Chip
                      color="default"
                      variant="flat"
                      size="sm"
                      startContent={<Spinner size="sm" color="current" />}
                    >
                      {t('mihomo.service.checkingDots')}
                    </Chip>
                  ) : (
                    <Chip
                      color={
                        connectionStatus === 'connected'
                          ? 'success'
                          : connectionStatus === 'disconnected'
                            ? 'danger'
                            : 'default'
                      }
                      variant="flat"
                      size="sm"
                    >
                      {getConnectionStatusText()}
                    </Chip>
                  )}
                </div>
              </CardBody>
            </Card>

            <div className="text-xs text-foreground/75 space-y-2 px-1">
              <div className="flex items-start gap-2">
                <span>{t('mihomo.service.hint1')}</span>
              </div>
              <div className="flex items-start gap-2">
                <span>{t('mihomo.service.hint2')}</span>
              </div>
              <div className="flex items-start gap-2">
                <span>{t('mihomo.service.hint3')}</span>
              </div>
              <div className="flex items-start gap-2">
                <span>{t('mihomo.service.hint4')}</span>
              </div>
            </div>
          </div>
        </ModalBody>
        <SecondaryModalFooter
          cancelText={t('common.close')}
          cancelDisabled={loading}
          onCancel={() => onChange(false)}
          extraActions={
            status === 'unknown' ? null : status === 'not-installed' ? (
              <Button
                size="sm"
                color="primary"
                variant="flat"
                radius="lg"
                onPress={() => handleAction(onInstall)}
                isLoading={loading}
                className="h-8 px-4 font-medium"
              >
                {t('mihomo.service.install')}
              </Button>
            ) : (
              <>
                <Button
                  size="sm"
                  color="primary"
                  variant="flat"
                  radius="lg"
                  className="h-8 px-3.5 font-medium"
                  onPress={() => handleAction(onInit)}
                  isLoading={loading}
                >
                  {t('mihomo.service.init')}
                </Button>
                <Button
                  size="sm"
                  color="primary"
                  variant="flat"
                  radius="lg"
                  className="h-8 px-3.5 font-medium"
                  onPress={() => handleAction(onRestart)}
                  isLoading={loading}
                >
                  {t('mihomo.service.restart')}
                </Button>
                {status === 'running' || status === 'need-init' ? (
                  <Button
                    size="sm"
                    color="warning"
                    variant="flat"
                    radius="lg"
                    className="h-8 px-3.5 font-medium"
                    onPress={() => handleAction(onStop)}
                    isLoading={loading}
                  >
                    {t('mihomo.service.stop')}
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    color="success"
                    variant="flat"
                    radius="lg"
                    onPress={() => handleAction(onStart, true)}
                    isLoading={loading}
                    className="h-8 px-4 font-medium"
                  >
                    {t('mihomo.service.start')}
                  </Button>
                )}
                <Button
                  size="sm"
                  color="danger"
                  variant="flat"
                  radius="lg"
                  className="h-8 px-3.5 font-medium"
                  onPress={() => handleAction(onUninstall)}
                  isLoading={loading}
                >
                  {t('mihomo.service.uninstall')}
                </Button>
              </>
            )
          }
        />
    </BaseModal>
  )
}

export default ServiceModal
