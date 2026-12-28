import { Button, Spinner } from '@heroui/react'
import ProxyProviderItem from '@renderer/components/profiles/proxy-provider-item'
import Viewer from '@renderer/components/resources/viewer'
import EmptyState from '@renderer/components/base/empty-state'
import {
  getRuntimeConfig,
  mihomoProxyProviders,
  mihomoUpdateProxyProviders
} from '@renderer/api/mihomo'
import { getHash } from '@renderer/utils/hash'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Layers, RefreshCw } from 'lucide-react'
import { useProfileConfig } from '@renderer/hooks/use-profile-config'
import useSWR from 'swr'
import { notifyError } from '@renderer/utils/notify'
import { useI18n } from '@renderer/i18n'
import { CARD_STYLES } from '@renderer/utils/card-styles'

const PROXY_PROVIDER_UPDATE_CONCURRENCY = 4

export const ProviderTabContent: React.FC<{ toolbarContainer?: HTMLDivElement | null }> = ({
  toolbarContainer
}) => {
  const { t } = useI18n()
  const { profileConfig } = useProfileConfig()
  const [providerUpdating, setProviderUpdating] = useState<Record<string, boolean>>({})
  const [updatingAll, setUpdatingAll] = useState(false)
  const updatingProvidersRef = useRef(new Set<string>())
  const [showProviderDetails, setShowProviderDetails] = useState({
    show: false,
    path: '',
    type: '',
    title: '',
    providerType: ''
  })
  const {
    data: providersData,
    error,
    isLoading,
    mutate: mutateProviders
  } = useSWR('mihomoProxyProviders', mihomoProxyProviders, {
    errorRetryInterval: 200,
    errorRetryCount: 10,
    revalidateIfStale: false,
    revalidateOnMount: true
  })
  const proxyProviders = useMemo(() => {
    if (!providersData) return []
    return Object.values(providersData.providers)
      .filter((provider) => provider.vehicleType !== 'Compatible')
      .sort((a, b) => {
        const order: Record<string, number> = { File: 1, Inline: 2, HTTP: 3 }
        return (order[a.vehicleType] || 4) - (order[b.vehicleType] || 4)
      })
  }, [providersData])

  useEffect(() => {
    void mutateProviders()
  }, [profileConfig, mutateProviders])

  useEffect(() => {
    if (!showProviderDetails.title) return

    const fetchProviderPath = async (name: string): Promise<void> => {
      try {
        const config = await getRuntimeConfig()
        const provider = config?.['proxy-providers']?.[name] as ProxyProviderConfig
        if (provider) {
          setShowProviderDetails((prev) => ({
            ...prev,
            show: true,
            path: provider.path || `proxies/${getHash(provider.url || '')}`
          }))
        }
      } catch {
        setShowProviderDetails((prev) => ({ ...prev, path: '' }))
      }
    }

    void fetchProviderPath(showProviderDetails.title)
  }, [showProviderDetails.title])

  const updateProvider = useCallback(
    async (name: string, options?: { skipMutate?: boolean }): Promise<boolean> => {
      if (updatingProvidersRef.current.has(name)) {
        return false
      }

      updatingProvidersRef.current.add(name)
      setProviderUpdating((prev) => ({ ...prev, [name]: true }))
      try {
        await mihomoUpdateProxyProviders(name)
        if (!options?.skipMutate) {
          await mutateProviders()
        }
        return true
      } catch (e) {
        notifyError(t('profiles.providerUpdateFailed', { name, error: String(e) }))
        return false
      } finally {
        updatingProvidersRef.current.delete(name)
        setProviderUpdating((prev) => ({ ...prev, [name]: false }))
      }
    },
    [mutateProviders, t]
  )

  const onProviderUpdate = useCallback(
    async (name: string): Promise<void> => {
      await updateProvider(name)
    },
    [updateProvider]
  )

  const updateAllProviders = useCallback(async (): Promise<void> => {
    if (updatingAll) return
    const providerNames = proxyProviders
      .map((provider) => provider.name)
      .filter((name) => !updatingProvidersRef.current.has(name))
    if (providerNames.length === 0) return

    setUpdatingAll(true)
    let nextIndex = 0
    let updatedAny = false
    const workerCount = Math.min(PROXY_PROVIDER_UPDATE_CONCURRENCY, providerNames.length)

    try {
      await Promise.all(
        Array.from({ length: workerCount }, async () => {
          while (nextIndex < providerNames.length) {
            const name = providerNames[nextIndex]
            nextIndex += 1
            const ok = await updateProvider(name, { skipMutate: true })
            if (ok) {
              updatedAny = true
            }
          }
        })
      )
      if (updatedAny) {
        await mutateProviders()
      }
    } finally {
      setUpdatingAll(false)
    }
  }, [mutateProviders, proxyProviders, updateProvider, updatingAll])

  const anyUpdating = updatingAll || Object.values(providerUpdating).some(Boolean)

  return (
    <div className="mx-2 h-full pb-4">
      {toolbarContainer &&
        !isLoading &&
        !error &&
        proxyProviders.length > 0 &&
        createPortal(
          <Button
            size="sm"
            variant="flat"
            className={`ml-auto gap-1.5 px-3 ${CARD_STYLES.TOOLBAR_PRIMARY_ACCENT}`}
            isLoading={anyUpdating}
            startContent={!anyUpdating && <RefreshCw className="text-[14px]" />}
            onPress={() => void updateAllProviders()}
          >
            {t('page.profiles.updateAllProviders')}
          </Button>,
          toolbarContainer
        )}

      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <Spinner size="sm" label={t('page.profiles.providersLoading')} />
        </div>
      ) : error ? (
        <div className="flex flex-wrap items-center justify-center gap-2 py-12" role="alert">
          <span className="text-sm text-danger">{t('page.profiles.providersLoadFailed')}</span>
          <Button size="sm" variant="light" onPress={() => void mutateProviders()}>
            {t('common.retry')}
          </Button>
        </div>
      ) : proxyProviders.length === 0 ? (
        <div className="h-full">
          <EmptyState icon={<Layers />} title={t('page.profiles.providersEmpty')} />
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {proxyProviders.map((provider, index) => (
            <ProxyProviderItem
              key={provider.name}
              provider={provider}
              index={index}
              updating={Boolean(providerUpdating[provider.name])}
              onUpdate={() => void onProviderUpdate(provider.name)}
              onView={() =>
                setShowProviderDetails((prev) => ({
                  ...prev,
                  show: false,
                  path: provider.name,
                  type: provider.vehicleType,
                  title: provider.name,
                  providerType: 'proxy-providers'
                }))
              }
            />
          ))}
        </div>
      )}
      {showProviderDetails.show && showProviderDetails.path && (
        <Viewer
          title={showProviderDetails.title}
          type={showProviderDetails.type}
          path={showProviderDetails.path}
          providerType={showProviderDetails.providerType}
          onClose={() =>
            setShowProviderDetails((prev) => ({ ...prev, show: false, path: '', title: '' }))
          }
        />
      )}
    </div>
  )
}
