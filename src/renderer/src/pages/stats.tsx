import React, { useState, useCallback, useMemo } from 'react'
import BasePage from '@renderer/components/base/base-page'
import { Button, Chip, Modal, ModalContent, ModalBody } from '@heroui/react'
import { clearTrafficStats } from '@renderer/utils/stats-ipc'
import { MdOutlineCleaningServices } from 'react-icons/md'
import { IoShieldCheckmark } from 'react-icons/io5'
import ConfirmModal from '@renderer/components/base/base-confirm'
import SecondaryModalCloseButton from '@renderer/components/base/secondary-modal-close'
import {
  createSecondaryModalClassNames,
  SECONDARY_MODAL_MOTION_PROPS
} from '@renderer/utils/modal-styles'
import { useMainPaneModalContentStyle } from '@renderer/hooks/use-main-pane-modal-style'

import StatusGrid from '@renderer/components/stats/status-grid'
import TrafficChart from '@renderer/components/stats/traffic-chart'
import {
  splitRuleLabel,
  TrafficRankingCard,
  TrafficSummaryCard
} from '@renderer/components/stats/traffic-ranking'
import RuleDetailList, { type RuleHitDetail } from '@renderer/components/stats/rule-detail-list'
import RealtimeMetricsPanel from '@renderer/components/stats/realtime-metrics-panel'
import { useTrafficStore } from '@renderer/store/use-traffic-store'
import { notifyError } from '@renderer/utils/notify'
import { useI18n } from '@renderer/i18n'

const EMPTY_RULE_HIT_DETAILS: RuleHitDetail[] = []

const TrafficSummarySection = React.memo(function TrafficSummarySection() {
  const sessionStats = useTrafficStore((state) => state.sessionStats)
  const routeStats = useTrafficStore((state) => state.routeStats)
  const dailyData = useTrafficStore((state) => state.dailyData)

  const todayStats = React.useMemo(() => {
    const now = new Date()
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
    return dailyData.find((item) => item.date === today) || { upload: 0, download: 0 }
  }, [dailyData])

  const { weekStats, monthStats } = React.useMemo(() => {
    const now = new Date()
    const currentYear = now.getFullYear()
    const currentMonth = now.getMonth()
    const weekStart = new Date(currentYear, currentMonth, now.getDate())
    weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7))

    return dailyData.reduce(
      (acc, item) => {
        const [year, month, day] = item.date.split('-').map(Number)
        if (!year || !month || !day) {
          return acc
        }

        const itemDate = new Date(year, month - 1, day)
        if (itemDate >= weekStart && itemDate <= now) {
          acc.weekStats.upload += item.upload
          acc.weekStats.download += item.download
        }
        if (itemDate.getFullYear() === currentYear && itemDate.getMonth() === currentMonth) {
          acc.monthStats.upload += item.upload
          acc.monthStats.download += item.download
        }

        return acc
      },
      {
        weekStats: { upload: 0, download: 0 },
        monthStats: { upload: 0, download: 0 }
      }
    )
  }, [dailyData])

  return (
    <TrafficSummaryCard
      session={sessionStats}
      today={todayStats}
      week={weekStats}
      month={monthStats}
      route={routeStats}
    />
  )
})

const TrafficRankingOnlySection = React.memo(function TrafficRankingOnlySection({
  onSelectRule
}: {
  onSelectRule: (rule: string) => void
}) {
  const ruleStats = useTrafficStore((state) => state.ruleStats)
  const ruleHitDetails = useTrafficStore((state) => state.ruleHitDetails)

  return (
    <TrafficRankingCard
      ruleStats={ruleStats}
      ruleHitDetails={ruleHitDetails}
      onSelectRule={onSelectRule}
    />
  )
})

const RuleDetailsModalSection = React.memo(function RuleDetailsModalSection({
  selectedRule,
  onClose
}: {
  selectedRule: string | null
  onClose: () => void
}) {
  const details = useTrafficStore((state) =>
    selectedRule
      ? (state.ruleHitDetails.get(selectedRule) ?? EMPTY_RULE_HIT_DETAILS)
      : EMPTY_RULE_HIT_DETAILS
  ) as RuleHitDetail[]
  const ruleStat = useTrafficStore((state) =>
    selectedRule ? state.ruleStats.get(selectedRule) : undefined
  )
  const modalContentStyle = useMainPaneModalContentStyle(960)
  const { t } = useI18n()

  const visibleDetails = useMemo(() => details.slice(0, 50), [details])
  const ruleParts = useMemo(
    () => (selectedRule ? splitRuleLabel(selectedRule) : { label: '' }),
    [selectedRule]
  )

  return (
    <Modal
      isOpen={!!selectedRule}
      aria-label={t('stats.ruleDetail', { rule: selectedRule || '' })}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      size="4xl"
      backdrop="blur"
      hideCloseButton
      motionProps={SECONDARY_MODAL_MOTION_PROPS}
      classNames={createSecondaryModalClassNames({
        base: 'rounded-[18px] max-h-[90vh]',
        wrapper: 'z-[9999]',
        backdrop: 'bg-black/40 backdrop-blur-sm'
      })}
    >
      <ModalContent className="overflow-hidden" style={modalContentStyle}>
        {(closeModal) => (
          <>
            <div className="flex flex-col gap-0 p-0 relative overflow-hidden bg-default-50/70 dark:bg-white/[0.03] border-b border-default-200/80 dark:border-white/10">
              <div className="absolute top-0 right-0 w-64 h-64 bg-primary/8 rounded-full blur-[80px] -translate-y-1/2 translate-x-1/2 pointer-events-none" />

              <SecondaryModalCloseButton
                onPress={closeModal}
                className="absolute right-2.5 top-2.5 z-50"
              />

              <div className="flex justify-between items-center px-2 py-2 z-10 app-drag">
                <div className="flex items-center gap-3 min-w-0 flex-1 pr-10">
                  <div className="w-13 h-13 rounded-[12px] bg-white dark:bg-zinc-900/75 border border-default-300/85 dark:border-white/15 shadow-[0_1px_3px_rgba(15,23,42,0.08),inset_0_1px_0_rgba(255,255,255,0.9)] dark:shadow-[0_2px_6px_rgba(0,0,0,0.32),inset_0_1px_0_rgba(255,255,255,0.08)] flex items-center justify-center shrink-0">
                    <div className="w-8 h-8 rounded-xl bg-primary/15 flex items-center justify-center">
                      <IoShieldCheckmark className="text-lg text-primary" />
                    </div>
                  </div>

                  <div className="flex flex-col min-w-0 flex-1 gap-1.5">
                    <h2
                      className="text-xl font-bold text-foreground tracking-tight truncate leading-tight"
                      title={selectedRule || ''}
                    >
                      {ruleParts.label || selectedRule || ''}
                    </h2>
                    <div className="flex items-center gap-2 flex-wrap">
                      <Chip
                        size="sm"
                        variant="flat"
                        color="primary"
                        className="h-5.5 px-1.5 bg-primary/10 text-primary text-[11px] font-medium"
                      >
                        {ruleParts.prefix || t('connections.detail.rule')}
                      </Chip>
                      <span className="inline-flex items-center h-5.5 px-2 rounded-full bg-default-200/65 dark:bg-white/[0.08] text-foreground/85 font-mono text-[11px] font-medium tabular-nums">
                        {t('stats.top50ByTime')}
                      </span>
                      <span className="inline-flex items-center h-5.5 px-2 rounded-full bg-default-200/65 dark:bg-white/[0.08] text-foreground/75 font-mono text-[11px] font-medium tabular-nums">
                        {t('stats.detailRecordCount', { count: visibleDetails.length })}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <ModalBody className="p-0 flex flex-col min-h-0 max-h-[calc(90vh-76px)] gap-0 bg-default-100/45 dark:bg-black/15">
              <RuleDetailList
                details={visibleDetails}
                selectedRule={selectedRule}
                ruleSummary={ruleStat}
              />
            </ModalBody>
          </>
        )}
      </ModalContent>
    </Modal>
  )
})

const Stats: React.FC = () => {
  const { t } = useI18n()
  const clearStats = useTrafficStore((state) => state.clearStats)

  // 清除统计数据状态
  const [clearingStats, setClearingStats] = useState(false)
  const [showClearConfirm, setShowClearConfirm] = useState(false)
  const [selectedRule, setSelectedRule] = useState<string | null>(null)

  // 清除统计数据
  const handleClearStats = useCallback(async () => {
    setClearingStats(true)
    try {
      await clearTrafficStats()
      clearStats() // Clear local store
    } catch (e) {
      notifyError(t('page.stats.clearFailed', { error: String(e) }), {
        title: t('page.stats.clearFailedTitle')
      })
    } finally {
      setClearingStats(false)
      setShowClearConfirm(false)
    }
  }, [clearStats, t])

  return (
    <BasePage
      title={
        <div className="flex items-center gap-2">
          <span>{t('page.stats.title')}</span>
          <Button
            size="sm"
            variant="light"
            color="default"
            isIconOnly
            className="h-6 w-6 min-w-0 app-nodrag text-foreground/75 hover:text-foreground"
            title={t('page.stats.clear')}
            isLoading={clearingStats}
            onPress={() => setShowClearConfirm(true)}
          >
            <MdOutlineCleaningServices className="text-base" />
          </Button>
        </div>
      }
    >
      {showClearConfirm && (
        <ConfirmModal
          onChange={setShowClearConfirm}
          title={t('page.stats.confirmClearTitle')}
          description={t('page.stats.confirmClearDescription')}
          confirmText={t('page.stats.confirmClear')}
          cancelText={t('common.cancel')}
          onConfirm={handleClearStats}
        />
      )}
      <div className="p-2 flex flex-col gap-2">
        {/* Row 1: Status Grid */}
        <StatusGrid />

        {/* Row 2: Realtime traffic + Traffic summary on first screen */}
        <div className="grid grid-cols-1 gap-2 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <TrafficChart />
          </div>
          <div className="lg:col-span-5">
            <TrafficSummarySection />
          </div>
        </div>

        {/* Row 3: Ranking list + Compact runtime curves */}
        <div className="grid grid-cols-1 gap-2 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <TrafficRankingOnlySection onSelectRule={setSelectedRule} />
          </div>
          <div className="lg:col-span-5">
            <RealtimeMetricsPanel />
          </div>
        </div>
      </div>

      {/* 规则命中详情弹窗 */}
      <RuleDetailsModalSection selectedRule={selectedRule} onClose={() => setSelectedRule(null)} />
    </BasePage>
  )
}

export default Stats
