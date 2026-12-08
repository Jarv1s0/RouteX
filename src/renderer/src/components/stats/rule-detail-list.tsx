import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ScrollShadow } from '@heroui/react'
import { IoArrowUp, IoArrowDown, IoCheckmark, IoCopy, IoDocumentTextOutline } from 'react-icons/io5'
import EmptyState from '@renderer/components/base/empty-state'
import { getNodeBadgeClass } from '@renderer/components/connections/shared'
import { calcTraffic } from '@renderer/utils/calc'
import { cleanNodeName, getFlag } from '@renderer/utils/flags'
import dayjs from 'dayjs'
import { useI18n } from '@renderer/i18n'
import { notifyError } from '@renderer/utils/notify'

export interface RuleHitDetail {
  id: string
  time: string
  host: string
  process: string
  proxy: string
  upload: number
  download: number
}

interface RuleSummary {
  hits: number
  upload: number
  download: number
}

interface RuleDetailListProps {
  details: RuleHitDetail[]
  selectedRule?: string | null
  ruleSummary?: RuleSummary
}

const NEUTRAL_CARD =
  'rounded-[12px] border border-default-200/85 dark:border-white/12 bg-white/95 dark:bg-zinc-900/60 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.03),0_2px_6px_rgba(0,0,0,0.22)]'

/** Format stored HH:mm:ss time strings or ISO timestamps consistently without dropping bare clock strings. */
function formatHitTime(rawTime?: string): string {
  if (!rawTime) return '-'
  const trimmed = rawTime.trim()
  if (/^\d{1,2}:\d{2}(?::\d{2})?$/.test(trimmed)) {
    return trimmed
  }
  const parsed = dayjs(trimmed)
  return parsed.isValid() ? parsed.format('HH:mm:ss') : '-'
}

function formatProcessDisplayName(rawProcess?: string): string {
  if (!rawProcess || rawProcess === '-') return 'System'
  const baseName = rawProcess.split(/[/\\]/).pop() || rawProcess
  return baseName.replace(/\.exe$/i, '') || baseName
}

const RuleDetailList: React.FC<RuleDetailListProps> = ({ details, selectedRule, ruleSummary }) => {
  const { t } = useI18n()
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const copyTimerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current)
      }
    }
  }, [])

  const summary = useMemo<RuleSummary>(() => {
    if (ruleSummary) return ruleSummary
    return details.reduce(
      (acc, item) => ({
        hits: acc.hits + 1,
        upload: acc.upload + (item.upload || 0),
        download: acc.download + (item.download || 0)
      }),
      { hits: 0, upload: 0, download: 0 }
    )
  }, [details, ruleSummary])

  const handleCopyHost = useCallback(async (rowKey: string, host: string) => {
    if (!host) return
    try {
      await navigator.clipboard.writeText(host)
      setCopiedId(rowKey)
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current)
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedId(null)
      }, 1500)
    } catch (error) {
      notifyError(error)
    }
  }, [])

  return (
    <div className="flex-1 min-h-0 p-1.5 flex flex-col gap-1.5">
      {/* 顶部汇总栏 — 与 ConnectionMetadata 顶部流量摘要条对齐 */}
      <div className={`${NEUTRAL_CARD} px-3 py-2 shrink-0`}>
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1.5">
            <div className="flex items-center gap-1.5 whitespace-nowrap">
              <IoArrowDown className="text-sm shrink-0 text-purple-500" />
              <div className="flex items-baseline leading-none gap-1 font-mono tabular-nums">
                <span className="font-semibold text-[13px] text-foreground">
                  {calcTraffic(summary.download)}
                </span>
                <span className="text-[11px] text-foreground/65">{t('stats.download')}</span>
              </div>
            </div>
            <div className="h-3.5 w-px shrink-0 bg-default-200/70 dark:bg-white/10" />
            <div className="flex items-center gap-1.5 whitespace-nowrap">
              <IoArrowUp className="text-sm shrink-0 text-sky-500" />
              <div className="flex items-baseline leading-none gap-1 font-mono tabular-nums">
                <span className="font-semibold text-[13px] text-foreground">
                  {calcTraffic(summary.upload)}
                </span>
                <span className="text-[11px] text-foreground/65">{t('stats.upload')}</span>
              </div>
            </div>
          </div>

          <div className="ml-auto flex items-center gap-2 min-w-0 max-w-full">
            <span className="inline-flex items-baseline gap-0.5 text-xs font-mono tabular-nums text-foreground/80 shrink-0">
              <span className="font-semibold text-foreground">{summary.hits}</span>
              <span className="text-[11px] text-foreground/60">{t('stats.hitsSuffix')}</span>
            </span>
            {selectedRule && (
              <span
                className="max-w-[240px] truncate rounded-md bg-primary/10 px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-primary"
                title={selectedRule}
              >
                {selectedRule}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* 连接明细分组列表 — 与 ConnectionMetadata 分组卡片及 ConnectionItem 行结构对齐 */}
      <div className={`${NEUTRAL_CARD} overflow-hidden flex-1 min-h-0 flex flex-col`}>
        {!details || details.length === 0 ? (
          <div className="h-[300px]">
            <EmptyState icon={<IoDocumentTextOutline />} title={t('stats.noDetailRecords')} />
          </div>
        ) : (
          <ScrollShadow className="max-h-[420px] w-full">
            <div className="divide-y divide-default-200/65 dark:divide-white/8">
              {details.map((hit, index) => {
                const rowKey = hit.id || `${hit.host}-${hit.time}-${index}`
                const formattedTime = formatHitTime(hit.time)
                const processName = formatProcessDisplayName(hit.process)
                const hostDisplay = hit.host || 'Unknown Host'
                const proxyName = hit.proxy || 'DIRECT'
                const flag = getFlag(proxyName)
                const isCopied = copiedId === rowKey

                return (
                  <div
                    key={rowKey}
                    className="group flex items-center justify-between gap-3 px-3 py-2 hover:bg-default-100/60 dark:hover:bg-white/[0.03] transition-colors"
                  >
                    {/* 左侧：进程 → 目标主机 + 语义化节点胶囊 */}
                    <div className="flex-1 min-w-0 flex flex-col gap-1.5">
                      <div className="flex items-center gap-1.5 text-[13px] min-w-0">
                        <span
                          className="font-semibold text-foreground shrink-0 max-w-[36%] truncate"
                          title={hit.process || 'System'}
                        >
                          {processName}
                        </span>
                        <span className="text-foreground/55 text-[11px] shrink-0">→</span>
                        <span
                          className="text-foreground/85 truncate font-mono text-[12.5px] select-text"
                          title={hostDisplay}
                        >
                          {hostDisplay}
                        </span>
                        {hit.host && (
                          <button
                            type="button"
                            onClick={() => handleCopyHost(rowKey, hit.host)}
                            aria-label={t('common.copy')}
                            title={t('common.copy')}
                            className={`shrink-0 rounded-md p-1 transition-all cursor-pointer ${
                              isCopied
                                ? 'text-success opacity-100'
                                : 'text-foreground/50 hover:text-primary hover:bg-default-200/60 dark:hover:bg-white/10 opacity-0 group-hover:opacity-100 focus:opacity-100'
                            }`}
                          >
                            {isCopied ? (
                              <IoCheckmark className="text-xs" />
                            ) : (
                              <IoCopy className="text-xs" />
                            )}
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-2 min-w-0">
                        <div className={`${getNodeBadgeClass(proxyName)} min-w-0 max-w-full`}>
                          {flag && (
                            <span className="flag-emoji text-[12px] leading-none shrink-0">
                              {flag}
                            </span>
                          )}
                          <span className="text-[11px] leading-4 font-medium truncate">
                            {cleanNodeName(proxyName)}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* 右侧：时间 + 上传/下载流量 */}
                    <div className="flex flex-col items-end justify-between self-stretch shrink-0 min-w-[120px] gap-1.5">
                      <span className="font-mono text-[11px] text-foreground/70 tabular-nums">
                        {formattedTime}
                      </span>
                      <div className="flex items-center gap-2 text-[11px] font-mono font-medium tabular-nums">
                        <span className="inline-flex items-center gap-0.5 text-sky-500">
                          <IoArrowUp className="text-[10px] opacity-80" />
                          <span>{calcTraffic(hit.upload)}</span>
                        </span>
                        <span className="inline-flex items-center gap-0.5 text-purple-500">
                          <IoArrowDown className="text-[10px] opacity-80" />
                          <span>{calcTraffic(hit.download)}</span>
                        </span>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </ScrollShadow>
        )}
      </div>
    </div>
  )
}

export default RuleDetailList
