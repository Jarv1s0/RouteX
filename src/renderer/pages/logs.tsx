import React from 'react'
import {
  Button,
  Dropdown,
  DropdownItem,
  DropdownMenu,
  DropdownTrigger,
  Input,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Select,
  SelectItem
} from '@heroui/react'
import { Virtuoso } from 'react-virtuoso'
import {
  AlignJustify,
  ArrowDown,
  Download,
  FileCode2,
  Pause,
  Play,
  ScrollText,
  SlidersHorizontal,
  Trash2
} from 'lucide-react'
import BasePage from '@renderer/components/base/base-page'
import ToolbarFilterInput from '@renderer/components/base/toolbar-filter-input'
import LogItem from '@renderer/components/logs/log-item'
import LogDetailModal from '@renderer/components/logs/log-detail-modal'
import { AiDiagnosticModal } from '@renderer/components/logs/ai-diagnostic-modal'
import EmptyState from '@renderer/components/base/empty-state'
import { useLogsPageModel } from '@renderer/hooks/use-logs-page-model'
import { CARD_STYLES } from '@renderer/utils/card-styles'
import { useI18n } from '@renderer/i18n'

const Logs: React.FC = () => {
  const { t } = useI18n()
  const {
    logs,
    paused,
    setPaused,
    filter,
    setFilter,
    deferredFilter,
    isRegex,
    setIsRegex,
    isInvalidRegex,
    compact,
    setCompact,
    isAtBottom,
    unreadCount,
    selectedLog,
    setSelectedLog,
    showAiDiagnostic,
    setShowAiDiagnostic,
    logDaysInput,
    setLogDaysInput,
    logLevel,
    virtuosoRef,
    filteredLogs,
    diagnosticViewLogs,
    activeChips,
    filterGroups,
    handleExportLogs,
    handleScrollToBottom,
    handleQuickFilter,
    handleCommitLogDays,
    handleLogLevelChange,
    handleClearLogs,
    handleResetFilters,
    handleAtBottomStateChange
  } = useLogsPageModel()

  return (
    <BasePage
      contentClassName="flex flex-col overflow-hidden"
      title={
        <div className="flex items-center gap-2">
          <span>{t('page.logs.title')}</span>
          <Popover
            placement="bottom-start"
            offset={8}
            classNames={{ content: `${CARD_STYLES.GLASS_POPOVER} p-3 w-56` }}
          >
            <PopoverTrigger>
              <Button
                size="sm"
                isIconOnly
                variant="light"
                aria-label={t('page.logs.settings')}
                title={t('page.logs.settings')}
                className="h-6 w-6 min-w-0 app-nodrag text-foreground/75 hover:text-foreground"
              >
                <SlidersHorizontal className="text-[14px]" />
              </Button>
            </PopoverTrigger>
            <PopoverContent>
              <div className="w-full flex flex-col gap-2">
                <span className="text-xs font-semibold text-foreground/85">
                  {t('page.logs.settings')}
                </span>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-foreground/75">{t('page.logs.retentionDays')}</span>
                  <div className="flex items-center gap-1">
                    <Input
                      size="sm"
                      type="number"
                      className="w-[54px]"
                      classNames={{
                        ...CARD_STYLES.GLASS_INPUT,
                        input: `${CARD_STYLES.GLASS_INPUT.input} text-center`
                      }}
                      aria-label={t('page.logs.retentionDays')}
                      min={1}
                      value={logDaysInput}
                      onValueChange={setLogDaysInput}
                      onBlur={handleCommitLogDays}
                    />
                    <span className="text-xs text-foreground/65">{t('page.logs.days')}</span>
                  </div>
                </div>
                <span className="text-[11px] text-foreground/55">{t('page.logs.retentionHint')}</span>
              </div>
            </PopoverContent>
          </Popover>
        </div>
      }
    >
      {selectedLog && <LogDetailModal log={selectedLog} onClose={() => setSelectedLog(null)} />}
      {showAiDiagnostic && (
        <AiDiagnosticModal
          viewLogs={diagnosticViewLogs}
          onClose={() => setShowAiDiagnostic(false)}
        />
      )}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
        <div className="shrink-0 z-40 bg-transparent w-full overflow-x-auto px-2 py-2">
          <div className={`w-full flex items-center gap-2 ${CARD_STYLES.GLASS_TOOLBAR}`}>
            <Select
              classNames={CARD_STYLES.GLASS_SELECT}
              popoverProps={{
                classNames: { content: 'min-w-[100px]' }
              }}
              listboxProps={{
                itemClasses: {
                  base: 'gap-2 px-2 rounded-lg data-[hover=true]:bg-default-100/50 dark:data-[hover=true]:bg-white/[0.08]',
                  selectedIcon: 'w-3 h-3'
                }
              }}
              className="w-[75px] shrink-0"
              size="sm"
              aria-label={t('page.logs.level')}
              selectedKeys={new Set([logLevel])}
              disallowEmptySelection={true}
              onSelectionChange={(v) => void handleLogLevelChange(v.currentKey as LogLevel)}
            >
              <SelectItem key="silent">{t('page.logs.silent')}</SelectItem>
              <SelectItem key="error">{t('page.logs.error')}</SelectItem>
              <SelectItem key="warning">{t('page.logs.warning')}</SelectItem>
              <SelectItem key="info">{t('page.logs.info')}</SelectItem>
              <SelectItem key="debug">{t('page.logs.debug')}</SelectItem>
            </Select>

            <ToolbarFilterInput
              value={filter}
              onValueChange={setFilter}
              placeholder={t('common.search')}
              title={t('page.logs.searchHint')}
              isInvalid={isInvalidRegex}
              startIcon={<ScrollText className="text-foreground/60 text-sm shrink-0" />}
              countLabel={`${filteredLogs.length} / ${logs.length}`}
              activeChips={activeChips}
              filterGroups={filterGroups}
              onResetFilters={handleResetFilters}
              extraEndContent={
                <div className="flex items-center gap-1 shrink-0">
                  {paused && (
                    <span className="px-1.5 py-0.5 rounded-full bg-warning/15 text-warning text-[10px] font-medium whitespace-nowrap">
                      {t('page.logs.pausedBadge')}
                    </span>
                  )}
                  <Button
                    size="sm"
                    variant={isRegex ? 'solid' : 'flat'}
                    title={t('page.logs.regexSearch')}
                    aria-label={t('page.logs.regexSearch')}
                    aria-pressed={isRegex}
                    className={`min-w-7 h-6 px-2 rounded-full text-xs font-mono font-semibold transition-all ${
                      isRegex
                        ? 'bg-primary text-primary-foreground border border-primary shadow-sm'
                        : 'bg-default-200/75 dark:bg-white/[0.055] text-foreground/80 border border-default-300/60 dark:border-white/[0.08] hover:bg-default-300/80 dark:hover:bg-white/[0.1] hover:text-foreground'
                    }`}
                    onPress={() => setIsRegex((prev) => !prev)}
                  >
                    .*
                  </Button>
                </div>
              }
            />

            <div className="flex items-center gap-1 shrink-0">
              <Button
                size="sm"
                isIconOnly
                title={t('page.logs.compactMode')}
                aria-label={t('page.logs.compactMode')}
                aria-pressed={compact}
                className={
                  compact
                    ? `bg-primary/[0.11] text-primary hover:bg-primary/[0.17] dark:bg-primary/[0.18] dark:text-primary-600 dark:hover:bg-primary/[0.24] ${CARD_STYLES.GLASS_TOOLBAR_BUTTON}`
                    : CARD_STYLES.TOOLBAR_ICON_BUTTON
                }
                variant="light"
                onPress={() => setCompact((prev) => !prev)}
              >
                <AlignJustify className="text-[14px]" />
              </Button>

              <Button
                size="sm"
                isIconOnly
                aria-label={paused ? t('page.logs.resume') : t('page.logs.pause')}
                title={paused ? t('page.logs.resume') : t('page.logs.pause')}
                className={
                  paused
                    ? `bg-warning/15 text-warning hover:bg-warning/20 dark:bg-warning/20 dark:hover:bg-warning/25 ${CARD_STYLES.GLASS_TOOLBAR_BUTTON}`
                    : CARD_STYLES.TOOLBAR_ICON_BUTTON
                }
                variant="light"
                onPress={() => {
                  setPaused(!paused)
                }}
              >
                {paused ? <Play className="text-[14px]" /> : <Pause className="text-[14px]" />}
              </Button>

              <Button
                size="sm"
                isIconOnly
                aria-label={t('page.logs.clear')}
                title={t('page.logs.clear')}
                className={`text-foreground/80 hover:text-danger hover:bg-danger/10 ${CARD_STYLES.GLASS_TOOLBAR_BUTTON}`}
                variant="light"
                onPress={handleClearLogs}
              >
                <Trash2 className="text-[14px]" />
              </Button>

              <Dropdown placement="bottom-end" classNames={CARD_STYLES.GLASS_DROPDOWN}>
                <DropdownTrigger>
                  <Button
                    size="sm"
                    isIconOnly
                    aria-label={t('page.logs.export')}
                    title={t('page.logs.export')}
                    className={`text-foreground/80 hover:text-primary hover:bg-primary/10 ${CARD_STYLES.GLASS_TOOLBAR_BUTTON}`}
                    variant="light"
                  >
                    <Download className="text-[14px]" />
                  </Button>
                </DropdownTrigger>
                <DropdownMenu
                  aria-label={t('page.logs.export')}
                  disabledKeys={filteredLogs.length === 0 ? ['export-logs'] : []}
                  onAction={(key) => {
                    if (key === 'export-logs') {
                      void handleExportLogs()
                    } else if (key === 'ai-diagnostic') {
                      setShowAiDiagnostic(true)
                    }
                  }}
                >
                  <DropdownItem key="export-logs" startContent={<Download className="h-4 w-4" />}>
                    {t('page.logs.exportRaw')}
                  </DropdownItem>
                  <DropdownItem
                    key="ai-diagnostic"
                    startContent={<FileCode2 className="h-4 w-4" />}
                  >
                    {t('page.logs.exportAiDiagnostic')}
                  </DropdownItem>
                </DropdownMenu>
              </Dropdown>
            </div>
          </div>
        </div>

        <div className="flex-1 min-h-0 relative">
          {filteredLogs.length === 0 ? (
            <EmptyState
              icon={<ScrollText />}
              title={t('page.logs.emptyTitle')}
              description={t('page.logs.emptyDescription')}
            />
          ) : (
            <Virtuoso
              ref={virtuosoRef}
              data={filteredLogs}
              initialTopMostItemIndex={filteredLogs.length - 1}
              followOutput={!paused && isAtBottom ? 'smooth' : false}
              atBottomStateChange={handleAtBottomStateChange}
              itemContent={(i, log) => (
                <LogItem
                  index={i}
                  id={log.id}
                  key={log.id ?? `${log.time ?? log.timestamp ?? ''}-${log.payload}-${i}`}
                  time={log.time}
                  timestamp={log.timestamp}
                  shortTime={log.shortTime}
                  type={log.type}
                  payload={log.payload}
                  compact={compact}
                  searchQuery={deferredFilter}
                  isRegexSearch={isRegex}
                  onPress={setSelectedLog}
                  onQuickFilter={handleQuickFilter}
                />
              )}
            />
          )}

          {!isAtBottom && filteredLogs.length > 0 && (
            <div className="absolute bottom-4 right-4 z-30">
              <Button
                size="sm"
                color="primary"
                variant="shadow"
                startContent={<ArrowDown className="text-sm" />}
                className="h-8 px-3 rounded-full text-xs font-medium"
                onPress={handleScrollToBottom}
              >
                {unreadCount > 0
                  ? `${t('page.logs.newLogsCount', { count: unreadCount })} · ${t('page.logs.scrollToBottom')}`
                  : t('page.logs.scrollToBottom')}
              </Button>
            </div>
          )}
        </div>
      </div>
    </BasePage>
  )
}

export default Logs
