import React, { useState, useRef, useCallback } from 'react'
import { Card, CardBody, Button, Input } from '@heroui/react'
import {
  Globe,
  Plus,
  RefreshCw,
  Sparkles,
  Wifi,
  X
} from 'lucide-react'
import { RemoteImage } from '@renderer/components/base/remote-image'
import { testConnectivity, checkStreamingUnlock } from '@renderer/api/tools'
import { CARD_STYLES } from '@renderer/utils/card-styles'
import { useI18n } from '@renderer/i18n'

interface CombinedTestTarget {
  id: string
  name: string
  url?: string
  icon?: string
  type: 'connectivity' | 'streaming'
  custom?: boolean
  status: 'idle' | 'queued' | 'testing' | 'success' | 'locked' | 'unlocked' | 'error'
  latency: number
  region?: string
  error?: string
}

interface StoredCustomTarget {
  id: string
  name: string
  url: string
}

const CUSTOM_TARGETS_STORAGE_KEY = 'routex:tools:customTargets'
const TEST_ALL_CONCURRENCY = 4

const defaultTargets = [
  {
    name: 'Google',
    url: 'https://www.google.com/generate_204',
    icon: 'https://cdn.jsdelivr.net/gh/Koolson/Qure/IconSet/Color/Google_Search.png'
  },
  {
    name: 'GitHub',
    url: 'https://github.com',
    icon: 'https://cdn.jsdelivr.net/gh/Koolson/Qure/IconSet/Color/GitHub.png'
  },
  {
    name: 'YouTube',
    url: 'https://www.youtube.com',
    icon: 'https://cdn.jsdelivr.net/gh/Koolson/Qure/IconSet/Color/YouTube.png'
  },
  {
    name: 'Cloudflare',
    url: 'https://1.1.1.1/cdn-cgi/trace',
    icon: 'https://cdn.jsdelivr.net/gh/Koolson/Qure/IconSet/Color/Cloudflare.png'
  },
  {
    name: 'Twitter',
    url: 'https://twitter.com',
    icon: 'https://cdn.jsdelivr.net/gh/Koolson/Qure/IconSet/Color/Twitter.png'
  },
  { name: 'Baidu', url: 'https://www.baidu.com', icon: 'https://www.baidu.com/favicon.ico' }
]

const defaultStreamingServices = [
  {
    key: 'chatgpt',
    name: 'ChatGPT',
    icon: 'https://cdn.jsdelivr.net/gh/Koolson/Qure/IconSet/Color/ChatGPT.png'
  },
  {
    key: 'gemini',
    name: 'Gemini'
  },
  {
    key: 'netflix',
    name: 'Netflix',
    icon: 'https://cdn.jsdelivr.net/gh/Koolson/Qure/IconSet/Color/Netflix.png'
  },
  {
    key: 'youtube',
    name: 'YouTube',
    icon: 'https://cdn.jsdelivr.net/gh/Koolson/Qure/IconSet/Color/YouTube.png'
  },
  {
    key: 'spotify',
    name: 'Spotify',
    icon: 'https://cdn.jsdelivr.net/gh/Koolson/Qure/IconSet/Color/Spotify.png'
  },
  {
    key: 'tiktok',
    name: 'TikTok',
    icon: 'https://cdn.jsdelivr.net/gh/Koolson/Qure/IconSet/Color/TikTok.png'
  }
]

function loadCustomTargets(): StoredCustomTarget[] {
  try {
    const raw = localStorage.getItem(CUSTOM_TARGETS_STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (item): item is StoredCustomTarget =>
        Boolean(item?.id) && Boolean(item?.name) && Boolean(item?.url)
    )
  } catch {
    return []
  }
}

function saveCustomTargets(targets: StoredCustomTarget[]): void {
  try {
    localStorage.setItem(CUSTOM_TARGETS_STORAGE_KEY, JSON.stringify(targets))
  } catch {
    // ignore storage errors
  }
}

function buildInitialTargets(): CombinedTestTarget[] {
  const customTargets = loadCustomTargets().map(
    (item): CombinedTestTarget => ({
      id: item.id,
      name: item.name,
      url: item.url,
      type: 'connectivity',
      custom: true,
      status: 'idle',
      latency: -1
    })
  )

  return [
    ...defaultTargets.map(
      (t): CombinedTestTarget => ({
        id: `conn:${t.name}`,
        ...t,
        type: 'connectivity',
        status: 'idle',
        latency: -1
      })
    ),
    ...customTargets,
    ...defaultStreamingServices.map(
      (s): CombinedTestTarget => ({
        id: s.key,
        name: s.name,
        icon: s.icon,
        type: 'streaming',
        status: 'idle',
        latency: -1
      })
    )
  ]
}

function getLatencyColorClass(latency: number): string {
  if (latency < 200) return 'text-success'
  if (latency <= 800) return 'text-warning'
  return 'text-danger'
}

function getLatencyDotClass(latency: number): string {
  if (latency < 200) return 'bg-success'
  if (latency <= 800) return 'bg-warning'
  return 'bg-danger'
}

export const ConnectivityTestPanel: React.FC = () => {
  const { t } = useI18n()
  const [testTargets, setTestTargets] = useState<CombinedTestTarget[]>(buildInitialTargets)
  const testTargetsRef = useRef(testTargets)
  testTargetsRef.current = testTargets
  const [allTesting, setAllTesting] = useState(false)
  const [showAddForm, setShowAddForm] = useState(false)
  const [customName, setCustomName] = useState('')
  const [customUrl, setCustomUrl] = useState('')

  const updateTargetById = useCallback(
    (id: string, patch: Partial<CombinedTestTarget>) => {
      setTestTargets((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)))
    },
    []
  )

  const testSingle = useCallback(
    async (id: string): Promise<void> => {
      const target = testTargetsRef.current.find((item) => item.id === id)
      if (!target) return

      updateTargetById(id, { status: 'testing', region: undefined, error: undefined })

      try {
        if (target.type === 'connectivity') {
          const result = await testConnectivity(target.url!, 5000)
          updateTargetById(id, {
            status: result.success ? 'success' : 'error',
            latency: result.latency,
            error: result.error
          })
        } else {
          const result = await checkStreamingUnlock(target.id)
          updateTargetById(id, {
            status: result.status,
            region: result.region,
            error: result.error
          })
        }
      } catch (e) {
        updateTargetById(id, {
          status: 'error',
          error: e instanceof Error ? e.message : String(e)
        })
      }
    },
    [updateTargetById]
  )

  const testAll = async (): Promise<void> => {
    if (allTesting) return
    setAllTesting(true)
    const ids = testTargetsRef.current.map((item) => item.id)
    setTestTargets((prev) =>
      prev.map((item) => ({
        ...item,
        status: 'queued',
        region: undefined,
        error: undefined
      }))
    )

    try {
      for (let index = 0; index < ids.length; index += TEST_ALL_CONCURRENCY) {
        const batch = ids.slice(index, index + TEST_ALL_CONCURRENCY).map((id) => testSingle(id))
        await Promise.allSettled(batch)
      }
    } finally {
      setAllTesting(false)
    }
  }

  const handleAddCustomTarget = (): void => {
    const trimmedName = customName.trim()
    let trimmedUrl = customUrl.trim()
    if (!trimmedName || !trimmedUrl) return
    if (!/^https?:\/\//i.test(trimmedUrl)) {
      trimmedUrl = `https://${trimmedUrl}`
    }
    const newId = `custom:${Date.now()}`
    const newTarget: CombinedTestTarget = {
      id: newId,
      name: trimmedName,
      url: trimmedUrl,
      type: 'connectivity',
      custom: true,
      status: 'idle',
      latency: -1
    }
    setTestTargets((prev) => {
      const streamingIndex = prev.findIndex((item) => item.type === 'streaming')
      const next =
        streamingIndex === -1
          ? [...prev, newTarget]
          : [...prev.slice(0, streamingIndex), newTarget, ...prev.slice(streamingIndex)]
      saveCustomTargets(
        next
          .filter((item) => item.custom && item.url)
          .map((item) => ({ id: item.id, name: item.name, url: item.url! }))
      )
      return next
    })
    setCustomName('')
    setCustomUrl('')
    setShowAddForm(false)
  }

  const handleRemoveCustomTarget = (id: string): void => {
    setTestTargets((prev) => {
      const next = prev.filter((item) => item.id !== id)
      saveCustomTargets(
        next
          .filter((item) => item.custom && item.url)
          .map((item) => ({ id: item.id, name: item.name, url: item.url! }))
      )
      return next
    })
  }

  const connectivityTargets = testTargets.filter((item) => item.type === 'connectivity')
  const streamingTargets = testTargets.filter((item) => item.type === 'streaming')

  const connectivityOkCount = connectivityTargets.filter((item) => item.status === 'success').length
  const streamingOkCount = streamingTargets.filter((item) => item.status === 'unlocked').length

  const renderTargetCard = (target: CombinedTestTarget): React.ReactNode => {
    const busy = target.status === 'testing' || target.status === 'queued'

    return (
      <div
        key={target.id}
        role="button"
        tabIndex={0}
        onClick={() => !busy && void testSingle(target.id)}
        onKeyDown={(e) => {
          if ((e.key === 'Enter' || e.key === ' ') && !busy) {
            e.preventDefault()
            void testSingle(target.id)
          }
        }}
        title={target.error || target.url || target.name}
        className={`group relative flex items-center justify-between gap-2 rounded-xl border border-default-200/55 bg-default-100/45 px-2.5 py-2 transition-colors select-none dark:border-white/[0.06] dark:bg-white/[0.03] ${
          busy
            ? 'cursor-wait opacity-75'
            : 'cursor-pointer hover:border-default-300/80 hover:bg-default-100/80 dark:hover:border-white/[0.12] dark:hover:bg-white/[0.06] active:scale-[0.99]'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2">
          {target.icon ? (
            <RemoteImage
              src={target.icon}
              alt={target.name}
              className="h-[18px] w-[18px] shrink-0 object-contain"
            />
          ) : target.id === 'gemini' ? (
            <Sparkles className="h-[18px] w-[18px] shrink-0 text-primary" />
          ) : (
            <Globe className="h-[18px] w-[18px] shrink-0 text-foreground/55" />
          )}
          <span className="truncate text-[13px] font-medium text-foreground">{target.name}</span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {target.status === 'testing' ? (
            <span className="text-[11px] font-medium text-primary animate-pulse">
              {t('tools.testing')}
            </span>
          ) : target.status === 'queued' ? (
            <span className="text-[11px] text-foreground/50">{t('tools.queued')}</span>
          ) : target.status === 'success' || target.status === 'unlocked' ? (
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap tabular-nums ${
                target.type === 'connectivity'
                  ? `font-mono ${getLatencyColorClass(target.latency)}`
                  : 'text-success'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                  target.type === 'connectivity'
                    ? getLatencyDotClass(target.latency)
                    : 'bg-success'
                }`}
              />
              <span>
                {target.type === 'connectivity'
                  ? `${target.latency} ms`
                  : target.region || t('tools.unlocked')}
              </span>
            </span>
          ) : target.status === 'locked' ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-danger whitespace-nowrap">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-danger" />
              <span>{t('tools.locked')}</span>
            </span>
          ) : target.status === 'error' ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-warning whitespace-nowrap">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-warning" />
              <span>{t('tools.testFailed')}</span>
            </span>
          ) : (
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 rounded-full bg-default-300/85 transition-colors group-hover:bg-primary/65 dark:bg-white/20"
            />
          )}

          {target.custom && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                handleRemoveCustomTarget(target.id)
              }}
              onKeyDown={(e) => e.stopPropagation()}
              className="rounded-full p-0.5 text-foreground/45 opacity-0 transition-opacity hover:bg-danger/15 hover:text-danger group-hover:opacity-100 focus:opacity-100 focus:outline-none"
              aria-label={t('common.delete')}
              title={t('common.delete')}
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>
    )
  }

  return (
    <Card className={`${CARD_STYLES.BASE} ${CARD_STYLES.INACTIVE}`}>
      <CardBody className="p-3 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Wifi className="h-4 w-4 text-foreground/55" />
            <span className="text-sm font-semibold text-foreground">{t('tools.networkTest')}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              size="sm"
              variant="light"
              className="h-7 px-2.5 text-xs text-foreground/70 hover:text-foreground"
              onPress={() => setShowAddForm((prev) => !prev)}
              startContent={<Plus className="h-3.5 w-3.5" />}
            >
              {t('tools.addCustomTarget')}
            </Button>
            <Button
              size="sm"
              color="primary"
              variant="flat"
              className="h-7 px-2.5 text-xs font-medium"
              isLoading={allTesting}
              isDisabled={allTesting}
              onPress={() => void testAll()}
              startContent={!allTesting && <RefreshCw className="h-3.5 w-3.5" />}
            >
              {t('tools.testAll')}
            </Button>
          </div>
        </div>

        {showAddForm && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-default-200/55 bg-default-100/45 p-2 dark:border-white/[0.06] dark:bg-white/[0.03] animate-fade-in">
            <Input
              size="sm"
              placeholder={t('tools.customTargetName')}
              value={customName}
              onValueChange={setCustomName}
              className="w-40"
              classNames={CARD_STYLES.GLASS_INPUT}
            />
            <Input
              size="sm"
              placeholder={t('tools.customTargetUrl')}
              value={customUrl}
              onValueChange={setCustomUrl}
              onKeyDown={(e) => e.key === 'Enter' && handleAddCustomTarget()}
              className="flex-1 min-w-[200px]"
              classNames={CARD_STYLES.GLASS_INPUT}
            />
            <Button size="sm" color="primary" variant="flat" onPress={handleAddCustomTarget}>
              {t('common.confirm')}
            </Button>
          </div>
        )}

        <div className="space-y-1.5">
          <div className="flex items-center justify-between px-0.5">
            <span className="text-xs font-medium text-foreground/55">
              {t('tools.connectivitySection')}
            </span>
            <span className="font-mono text-[11px] tabular-nums text-foreground/50">
              {connectivityOkCount}/{connectivityTargets.length}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {connectivityTargets.map(renderTargetCard)}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between px-0.5">
            <span className="text-xs font-medium text-foreground/55">
              {t('tools.streamingSection')}
            </span>
            <span className="font-mono text-[11px] tabular-nums text-foreground/50">
              {streamingOkCount}/{streamingTargets.length}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {streamingTargets.map(renderTargetCard)}
          </div>
        </div>
      </CardBody>
    </Card>
  )
}
