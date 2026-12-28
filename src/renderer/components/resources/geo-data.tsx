import { notifyError, notifyInfo, notifySuccess } from '@renderer/utils/notify'
import { Button, Divider, Input, Tab, Tabs, Tooltip } from '@heroui/react'
import SettingCard from '@renderer/components/base/base-setting-card'
import SettingItem from '@renderer/components/base/base-setting-item'
import GeoDownloadProgress from '@renderer/components/resources/geo-download-progress'
import { useControledMihomoConfig } from '@renderer/hooks/use-controled-mihomo-config'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useI18n, type TranslationKey } from '@renderer/i18n'
import {
  cancelGeoDataDownload,
  getGeoDataStatus,
  importGeoDataFile,
  mihomoUpgradeGeoFile
} from '@renderer/api/mihomo'
import { getFilePath } from '@renderer/api/file'
import { Check, CloudDownload, FolderUp, Pencil, RotateCcw, X } from 'lucide-react'
import { CARD_STYLES } from '@renderer/utils/card-styles'
import { ON, onIpc } from '@renderer/utils/ipc-channels'
import { DEFAULT_GEOX_URL } from '@shared/defaults/runtime'
import type { GeoDataDownloadStatusEvent, GeoDataKey, GeoDataStatusItem } from '@shared/ipc'

import AppSwitch from '@renderer/components/base/app-switch'

const geoDataKeys: Array<{ key: GeoDataKey; titleKey: TranslationKey }> = [
  { key: 'geoip', titleKey: 'resources.geoip' },
  { key: 'geosite', titleKey: 'resources.geosite' },
  { key: 'mmdb', titleKey: 'resources.mmdb' },
  { key: 'asn', titleKey: 'resources.asn' }
]

const defaultGeoxUrl: Record<GeoDataKey, string> = DEFAULT_GEOX_URL

/**
 * 将 Geo 数据源 URL 拆分为可自适应省略的前缀与末尾文件名，宽屏展示完整地址，窄屏保留文件名不截断。
 */
export function splitGeoUrlForDisplay(rawUrl: string): { prefix: string; suffix: string } {
  const trimmed = rawUrl.trim()
  if (!trimmed) return { prefix: '', suffix: '' }

  const protocolIdx = trimmed.indexOf('://')
  const searchStart = protocolIdx >= 0 ? protocolIdx + 3 : 0
  const lastSlash = trimmed.lastIndexOf('/')

  if (lastSlash > searchStart && lastSlash < trimmed.length - 1) {
    return {
      prefix: trimmed.slice(0, lastSlash),
      suffix: trimmed.slice(lastSlash)
    }
  }

  return { prefix: trimmed, suffix: '' }
}

const GeoData: React.FC = () => {
  const { t } = useI18n()
  const { controledMihomoConfig, patchControledMihomoConfig } = useControledMihomoConfig()
  const {
    'geox-url': geoxUrlRaw,
    'geodata-mode': geoMode = false,
    'geo-auto-update': geoAutoUpdate = false,
    'geo-update-interval': geoUpdateInterval = 24
  } = controledMihomoConfig || {}

  const geoxUrl = useMemo<Record<GeoDataKey, string>>(
    () => ({
      geoip: geoxUrlRaw?.geoip || defaultGeoxUrl.geoip,
      geosite: geoxUrlRaw?.geosite || defaultGeoxUrl.geosite,
      mmdb: geoxUrlRaw?.mmdb || defaultGeoxUrl.mmdb,
      asn: geoxUrlRaw?.asn || defaultGeoxUrl.asn
    }),
    [geoxUrlRaw?.geoip, geoxUrlRaw?.geosite, geoxUrlRaw?.mmdb, geoxUrlRaw?.asn]
  )

  const [inputs, setInputs] = useState<Record<GeoDataKey, string>>(geoxUrl)
  const [editing, setEditing] = useState<Partial<Record<GeoDataKey, boolean>>>({})
  const [intervalInput, setIntervalInput] = useState(() => geoUpdateInterval.toString())

  const [previousInterval, setPreviousInterval] = useState(geoUpdateInterval)
  if (previousInterval !== geoUpdateInterval) {
    setPreviousInterval(geoUpdateInterval)
    setIntervalInput(geoUpdateInterval.toString())
  }
  const [saving, setSaving] = useState<Partial<Record<GeoDataKey, boolean>>>({})
  const [downloading, setDownloading] = useState<Partial<Record<GeoDataKey, boolean>>>({})
  const [importingKey, setImportingKey] = useState<Partial<Record<GeoDataKey, boolean>>>({})
  const [statusMap, setStatusMap] = useState<Partial<Record<GeoDataKey, GeoDataStatusItem>>>({})
  const [downloadEvents, setDownloadEvents] = useState<
    Partial<Record<GeoDataKey, GeoDataDownloadStatusEvent>>
  >({})
  const editingRef = useRef<Partial<Record<GeoDataKey, boolean>>>({})
  const pickingFileRef = useRef(false)

  const refreshStatus = useCallback(async (): Promise<void> => {
    try {
      const items = await getGeoDataStatus()
      if (!Array.isArray(items)) return
      const next: Partial<Record<GeoDataKey, GeoDataStatusItem>> = {}
      for (const item of items) {
        next[item.key] = item
      }
      setStatusMap(next)
    } catch {
      // 测试或无桌面后端环境下静默跳过状态查询
    }
  }, [])

  const setRowEditing = (key: GeoDataKey, nextEditing: boolean): void => {
    const next = { ...editingRef.current, [key]: nextEditing }
    editingRef.current = next
    setEditing(next)
  }

  const [previousGeoxUrl, setPreviousGeoxUrl] = useState(geoxUrl)
  if (previousGeoxUrl !== geoxUrl) {
    setPreviousGeoxUrl(geoxUrl)
    setInputs((prev) => {
      let changed = false
      const next = { ...prev }
      for (const { key } of geoDataKeys) {
        if (!editing[key] && prev[key] !== geoxUrl[key]) {
          next[key] = geoxUrl[key]
          changed = true
        }
      }
      return changed ? next : prev
    })
  }

  useEffect(() => {
    void refreshStatus()
    return onIpc(ON.geoDataDownloadStatus, (payload?: GeoDataDownloadStatusEvent) => {
      if (!payload?.key) return
      setDownloadEvents((prev) => {
        const next = { ...prev }
        if (
          payload.status === 'completed' ||
          payload.status === 'failed' ||
          payload.status === 'cancelled'
        ) {
          delete next[payload.key]
        } else {
          next[payload.key] = payload
        }
        return next
      })
      if (payload.status === 'completed') {
        void refreshStatus()
      }
    })
  }, [refreshStatus])

  const startEditing = (key: GeoDataKey): void => {
    setInputs((prev) => ({ ...prev, [key]: geoxUrl[key] }))
    setRowEditing(key, true)
  }

  const cancelEditing = (key: GeoDataKey): void => {
    setInputs((prev) => ({ ...prev, [key]: geoxUrl[key] }))
    setRowEditing(key, false)
  }

  const saveGeoUrl = async (key: GeoDataKey): Promise<void> => {
    const nextUrl = inputs[key].trim()
    if (!nextUrl) return

    if (nextUrl === geoxUrl[key]) {
      setInputs((prev) => ({ ...prev, [key]: nextUrl }))
      setRowEditing(key, false)
      return
    }

    setSaving((prev) => ({ ...prev, [key]: true }))
    try {
      await patchControledMihomoConfig({ 'geox-url': { ...geoxUrl, [key]: nextUrl } })
      setInputs((prev) => ({ ...prev, [key]: nextUrl }))
      setRowEditing(key, false)
    } catch (error) {
      notifyError(error)
    } finally {
      setSaving((prev) => ({ ...prev, [key]: false }))
    }
  }

  const downloadGeoFile = async (key: GeoDataKey, title: string): Promise<void> => {
    const targetUrl = inputs[key].trim() || geoxUrl[key]
    setDownloading((prev) => ({ ...prev, [key]: true }))
    try {
      await mihomoUpgradeGeoFile(key, targetUrl)
      notifySuccess(t('resources.downloadGeoDataItemSuccess', { name: title }))
      await refreshStatus()
    } catch (e) {
      if (String(e).includes('已取消')) {
        notifyInfo(t('resources.downloadGeoDataCancelled', { name: title }))
      } else {
        notifyError(e)
      }
    } finally {
      setDownloading((prev) => ({ ...prev, [key]: false }))
      setDownloadEvents((prev) => {
        const next = { ...prev }
        delete next[key]
        return next
      })
    }
  }

  const cancelDownload = async (key: GeoDataKey): Promise<void> => {
    try {
      await cancelGeoDataDownload(key)
    } catch (error) {
      notifyError(error)
    }
  }

  const importLocalGeoFile = async (key: GeoDataKey, title: string): Promise<void> => {
    if (pickingFileRef.current || importingKey[key]) return
    const extensions = key === 'geoip' || key === 'geosite' ? ['dat'] : ['mmdb', 'metadb']
    pickingFileRef.current = true
    let selectedFile: string | undefined
    try {
      const files = await getFilePath(extensions)
      selectedFile = files?.[0]
    } catch (error) {
      notifyError(error)
      return
    } finally {
      pickingFileRef.current = false
    }

    if (!selectedFile) return

    setImportingKey((prev) => ({ ...prev, [key]: true }))
    try {
      await importGeoDataFile(key, selectedFile)
      notifySuccess(t('resources.importGeoDataItemSuccess', { name: title }))
      await refreshStatus()
    } catch (error) {
      notifyError(error)
    } finally {
      setImportingKey((prev) => ({ ...prev, [key]: false }))
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <SettingCard>
        {geoDataKeys.map(({ key, titleKey }, index) => {
          const titleStr = t(titleKey)
          const savedUrl = geoxUrl[key]
          const draftUrl = inputs[key]
          const isEditing = Boolean(editing[key])
          const isBusy = Boolean(downloading[key])
          const isImporting = Boolean(importingKey[key])
          const activeEvent = downloadEvents[key]
          const isStreaming = Boolean(activeEvent) || isBusy
          const isSaving = Boolean(saving[key])
          const isCustom = draftUrl !== defaultGeoxUrl[key]
          const hasDivider = index < geoDataKeys.length - 1
          const itemStatus = statusMap[key]
          const statusTooltip = itemStatus
            ? t(itemStatus.available ? 'resources.statusReady' : 'resources.statusMissing')
            : undefined

          const { prefix, suffix } = splitGeoUrlForDisplay(savedUrl)

          return (
            <div key={key} className="select-text w-full">
              <div className="min-h-[32px] flex items-center gap-3 pr-2">
                <Tooltip placement="top" delay={200} isDisabled={!itemStatus} content={statusTooltip}>
                  <div className="flex w-[136px] shrink-0 items-center gap-2">
                    {itemStatus && (
                      <span
                        aria-label={statusTooltip}
                        className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full transition-colors ${
                          itemStatus.available
                            ? 'bg-success'
                            : 'bg-default-300 dark:bg-default-500/60'
                        }`}
                      />
                    )}
                    <h4 className="min-w-0 truncate text-sm font-medium whitespace-nowrap text-foreground">
                      {titleStr}
                    </h4>
                  </div>
                </Tooltip>

                {isEditing ? (
                  <div className="flex min-w-0 flex-1 items-center gap-1">
                    <Input
                      size="sm"
                      autoFocus
                      aria-label={titleStr}
                      className="min-w-0 flex-1"
                      classNames={CARD_STYLES.SETTING_INPUT}
                      value={draftUrl}
                      onValueChange={(value) => setInputs((prev) => ({ ...prev, [key]: value }))}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault()
                          void saveGeoUrl(key)
                        } else if (event.key === 'Escape') {
                          event.preventDefault()
                          event.stopPropagation()
                          cancelEditing(key)
                        }
                      }}
                    />
                    {isCustom && (
                      <Button
                        isIconOnly
                        size="sm"
                        variant="light"
                        isDisabled={isSaving}
                        className={`${CARD_STYLES.MANAGEMENT_ACTION_BUTTON} text-foreground/70 hover:text-foreground`}
                        aria-label={`${t('common.reset')} ${titleStr}`}
                        title={t('common.reset')}
                        onPress={() =>
                          setInputs((prev) => ({ ...prev, [key]: defaultGeoxUrl[key] }))
                        }
                      >
                        <RotateCcw className="text-[14px]" />
                      </Button>
                    )}
                    <Button
                      isIconOnly
                      size="sm"
                      variant="light"
                      isLoading={isSaving}
                      isDisabled={!draftUrl.trim()}
                      className={`${CARD_STYLES.MANAGEMENT_ACTION_BUTTON} text-success-600 dark:text-success-400 hover:bg-success/10`}
                      aria-label={`${t('common.save')} ${titleStr}`}
                      title={t('common.save')}
                      onPress={() => void saveGeoUrl(key)}
                    >
                      <Check className="text-[14px]" />
                    </Button>
                    <Button
                      isIconOnly
                      size="sm"
                      variant="light"
                      isDisabled={isSaving}
                      className={`${CARD_STYLES.MANAGEMENT_ACTION_BUTTON} text-danger-600 dark:text-danger-400 hover:bg-danger/10`}
                      aria-label={`${t('common.cancel')} ${titleStr}`}
                      title={t('common.cancel')}
                      onPress={() => cancelEditing(key)}
                    >
                      <X className="text-[14px]" />
                    </Button>
                  </div>
                ) : (
                  <div className="flex min-w-0 flex-1 items-center justify-between gap-2">
                    <span
                      className="flex min-w-0 items-center text-xs text-foreground/65"
                      title={savedUrl}
                    >
                      <span className="min-w-0 truncate">{prefix}</span>
                      {suffix && <span className="max-w-[55%] shrink-0 truncate">{suffix}</span>}
                    </span>
                    <div className="flex shrink-0 items-center gap-1">
                      <Button
                        isIconOnly
                        size="sm"
                        variant="light"
                        className={`${CARD_STYLES.MANAGEMENT_ACTION_BUTTON} text-foreground/70 hover:text-foreground`}
                        aria-label={`${t('common.edit')} ${titleStr}`}
                        title={t('common.edit')}
                        onPress={() => startEditing(key)}
                      >
                        <Pencil className="text-[14px]" />
                      </Button>
                      <Button
                        isIconOnly
                        size="sm"
                        variant="light"
                        isLoading={isImporting}
                        isDisabled={isStreaming}
                        className={`${CARD_STYLES.MANAGEMENT_ACTION_BUTTON} text-foreground/70 hover:text-primary hover:bg-primary/10`}
                        aria-label={t('resources.importGeoDataItem', { name: titleStr })}
                        title={t('resources.importGeoDataItem', { name: titleStr })}
                        onPress={() => void importLocalGeoFile(key, titleStr)}
                      >
                        <FolderUp className="text-[14px]" />
                      </Button>
                      {isStreaming ? (
                        <Button
                          isIconOnly
                          size="sm"
                          variant="light"
                          className={`${CARD_STYLES.MANAGEMENT_ACTION_BUTTON} text-danger-600 dark:text-danger-400 hover:bg-danger/10`}
                          aria-label={t('resources.cancelDownloadItem', { name: titleStr })}
                          title={t('resources.cancelDownloadItem', { name: titleStr })}
                          onPress={() => void cancelDownload(key)}
                        >
                          <X className="text-[14px]" />
                        </Button>
                      ) : (
                        <Button
                          isIconOnly
                          size="sm"
                          variant="light"
                          className={`${CARD_STYLES.MANAGEMENT_ACTION_BUTTON} text-foreground/70 hover:text-primary hover:bg-primary/10`}
                          isLoading={isBusy}
                          aria-label={t('resources.downloadGeoDataItem', { name: titleStr })}
                          title={t('resources.downloadGeoDataItem', { name: titleStr })}
                          onPress={() => void downloadGeoFile(key, titleStr)}
                        >
                          <CloudDownload className="text-[14px]" />
                        </Button>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {activeEvent && (
                <GeoDownloadProgress
                  event={activeEvent}
                  label={titleStr}
                  className="mt-1.5 pr-2 pl-[148px]"
                />
              )}

              {hasDivider && <Divider className="my-2 bg-default-200/50 dark:bg-white/[0.06]" />}
            </div>
          )
        })}
      </SettingCard>

      <SettingCard>
        <SettingItem title={t('resources.geoMode')} divider>
          <Tabs
            size="sm"
            classNames={CARD_STYLES.COMPACT_TABS}
            selectedKey={geoMode ? 'dat' : 'db'}
            onSelectionChange={(key) => {
              patchControledMihomoConfig({ 'geodata-mode': key === 'dat' }).catch((error) =>
                notifyError(error)
              )
            }}
          >
            <Tab key="db" title="db" />
            <Tab key="dat" title="dat" />
          </Tabs>
        </SettingItem>
        <SettingItem title={t('resources.autoUpdate')} divider={geoAutoUpdate}>
          <AppSwitch
            size="sm"
            isSelected={geoAutoUpdate}
            onValueChange={(v) => {
              patchControledMihomoConfig({ 'geo-auto-update': v }).catch((error) =>
                notifyError(error)
              )
            }}
          />
        </SettingItem>
        {geoAutoUpdate && (
          <SettingItem title={t('resources.updateIntervalHours')}>
            <Input
              size="sm"
              type="number"
              className="w-[100px]"
              classNames={CARD_STYLES.SETTING_INPUT}
              value={intervalInput}
              onValueChange={(v) => {
                setIntervalInput(v)
                const trimmed = v.trim()
                if (/^\d+$/.test(trimmed)) {
                  const parsed = Number.parseInt(trimmed, 10)
                  if (parsed >= 1) {
                    patchControledMihomoConfig({ 'geo-update-interval': parsed }).catch((error) =>
                      notifyError(error)
                    )
                  }
                }
              }}
              onBlur={() => {
                const trimmed = intervalInput.trim()
                const parsed = /^\d+$/.test(trimmed) ? Number.parseInt(trimmed, 10) : Number.NaN
                if (!Number.isInteger(parsed) || parsed < 1) {
                  setIntervalInput(geoUpdateInterval.toString())
                }
              }}
            />
          </SettingItem>
        )}
      </SettingCard>
    </div>
  )
}

export default GeoData
