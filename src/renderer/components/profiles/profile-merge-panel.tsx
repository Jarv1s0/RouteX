import { Button, Spinner } from '@heroui/react'
import { Check, ChevronRight, GitMerge, TriangleAlert } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import useSWR from 'swr'
import { useProfileConfig } from '@renderer/hooks/use-profile-config'
import HelpTooltip from '@renderer/components/base/help-tooltip'
import { useI18n } from '@renderer/i18n'
import { ON, onIpc } from '@renderer/utils/ipc-channels'
import { getProfileMergeReport, setProfileMergeTargets } from '@renderer/api/profile'
import { notifyError } from '@renderer/utils/notify'
import { CARD_STYLES } from '@renderer/utils/card-styles'

export default function ProfileMergePanel(): React.JSX.Element {
  const { t } = useI18n()
  const { profileConfig, mutateProfileConfig } = useProfileConfig()
  const current = profileConfig?.current
  const {
    data: report,
    error,
    isValidating,
    mutate
  } = useSWR(profileConfig ? ['getProfileMergeReport', current] : null, getProfileMergeReport)
  const savedTargetsKey = JSON.stringify(
    current ? (profileConfig?.mergeTargets?.[current] ?? []) : []
  )
  const savedTargets = useMemo(() => JSON.parse(savedTargetsKey) as string[], [savedTargetsKey])
  const [targets, setTargets] = useState<string[]>(savedTargets)
  const [saving, setSaving] = useState(false)
  const [targetsExpanded, setTargetsExpanded] = useState<boolean | null>(null)

  const [previousSource, setPreviousSource] = useState({ current, savedTargets })
  if (previousSource.current !== current || previousSource.savedTargets !== savedTargets) {
    setPreviousSource({ current, savedTargets })
    setTargets(savedTargets)
    if (previousSource.current !== current) setTargetsExpanded(null)
  }

  useEffect(() => {
    void mutate()
  }, [profileConfig, mutate])

  useEffect(() => {
    const refresh = (): void => {
      void mutate()
    }
    const cleanups = [
      ON.profileConfigUpdated,
      ON.overrideConfigUpdated,
      ON.controledMihomoConfigUpdated,
      ON.appConfigUpdated,
      ON.quickRulesConfigUpdated
    ].map((channel) => onIpc(channel, refresh))
    return () => cleanups.forEach((cleanup) => cleanup())
  }, [mutate])

  const availableTargets = useMemo(
    () => Array.from(new Set([...(report?.availableTargets ?? []), ...savedTargets])),
    [report?.availableTargets, savedTargets]
  )
  const targetSet = useMemo(() => new Set(targets), [targets])
  const missingTargetSet = useMemo(
    () => new Set(report?.missingTargets ?? []),
    [report?.missingTargets]
  )
  const appliedTargetMap = useMemo(() => {
    const map = new Map<string, ProfileMergeReport['targets'][number]>()
    for (const item of report?.targets ?? []) {
      map.set(item.name, item)
    }
    return map
  }, [report?.targets])

  const changed =
    targets.length !== savedTargets.length || targets.some((name) => !savedTargets.includes(name))
  const ready = Boolean(report && report.primaryId === current && !error)
  const providerCount =
    report?.members.reduce((count, member) => count + member.providers.length, 0) ?? 0
  const warningCount = report
    ? report.missingTargets.length +
      report.targets.reduce(
        (count, target) => count + target.skippedNodes.length + target.skippedProviders.length,
        0
      ) +
      report.members.reduce(
        (count, member) => count + member.discarded.length + member.discardedProviders.length,
        0
      )
    : 0
  const cycleTargets = useMemo(
    () =>
      (report?.targets ?? []).filter(
        (target) => target.skippedNodes.length > 0 || target.skippedProviders.length > 0
      ),
    [report?.targets]
  )

  const formatCounts = (nodes: number, providers: number): string =>
    [
      nodes > 0 || providers === 0 ? t('profiles.merge.nodeCount', { count: nodes }) : null,
      providers > 0 ? t('profiles.merge.providerCount', { count: providers }) : null
    ]
      .filter(Boolean)
      .join(' · ')

  const toggleTarget = (name: string): void => {
    if (saving || isValidating) return
    setTargets((prev) =>
      prev.includes(name) ? prev.filter((item) => item !== name) : [...prev, name]
    )
  }

  const selectAllTargets = (): void => {
    if (saving || isValidating) return
    setTargets(availableTargets.filter((name) => !missingTargetSet.has(name)))
  }

  const clearTargets = (): void => {
    if (saving || isValidating) return
    setTargets([])
  }

  const save = async (): Promise<void> => {
    if (!current || !ready) return
    setSaving(true)
    try {
      await setProfileMergeTargets(current, targets)
    } catch (e) {
      notifyError(e, { title: t('profiles.saveConfigFailed') })
    } finally {
      mutateProfileConfig()
      void mutate()
      setSaving(false)
    }
  }

  const primaryMember = ready ? report!.members.find((member) => member.primary) : undefined
  const secondaryCount = ready ? Math.max(0, report!.members.length - 1) : 0
  const totalNodes = ready
    ? report!.members.reduce((count, member) => count + member.nodes.length, 0)
    : 0
  const sourceSummaryText = ready
    ? t('profiles.merge.summary', {
        members: report!.members.length,
        nodes: totalNodes
      }) +
      (providerCount > 0
        ? ' · ' + t('profiles.merge.providerCount', { count: providerCount })
        : '')
    : ''

  const validTargets = availableTargets.filter((name) => !missingTargetSet.has(name))
  const allValidSelected =
    validTargets.length > 0 && validTargets.every((name) => targetSet.has(name))

  const hasTargetAlert = Boolean(
    report && (report.missingTargets.length > 0 || cycleTargets.length > 0)
  )
  const isTargetsOpen = targetsExpanded ?? (savedTargets.length > 0 || hasTargetAlert)

  return (
    <div className="mx-2 mb-4 space-y-3">
      <div
        className={`flex flex-wrap items-center justify-between gap-2 border ${CARD_STYLES.ROUNDED} ${CARD_STYLES.INACTIVE} px-3.5 py-2.5`}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <GitMerge className="h-4 w-4" />
          </div>
          {ready ? (
            <span className="text-sm font-semibold text-foreground break-all">
              {primaryMember
                ? t('profiles.merge.summaryPrimary', {
                    primary: primaryMember.name,
                    extra: secondaryCount
                  })
                : sourceSummaryText}
            </span>
          ) : error ? (
            <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-danger">
              <span className="break-all">
                {t('profiles.merge.loadFailed')}: {String(error)}
              </span>
              <Button
                size="sm"
                variant="light"
                onPress={() => {
                  void mutate()
                }}
              >
                {t('profiles.merge.retry')}
              </Button>
            </div>
          ) : (
            <div role="status" className="flex items-center gap-2 text-sm text-foreground/75">
              <Spinner size="sm" />
              <span>{t('profiles.merge.loading')}</span>
            </div>
          )}
        </div>

        {ready && (
          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
            {savedTargets.length > 0 ? (
              <span className="inline-flex items-center rounded-full bg-emerald-500/12 px-2.5 py-0.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                {t('profiles.merge.appliedTargets', { count: savedTargets.length })}
              </span>
            ) : (
              <span className="inline-flex items-center rounded-full bg-default-200/60 px-2.5 py-0.5 text-xs font-medium text-foreground/75 dark:bg-white/[0.07]">
                {t('profiles.merge.pendingTargets')}
              </span>
            )}
            {warningCount > 0 && (
              <span
                role="status"
                className="inline-flex items-center gap-1 rounded-full bg-warning/15 px-2.5 py-0.5 text-xs font-medium text-warning"
              >
                <TriangleAlert className="h-3.5 w-3.5" />
                <span>{t('profiles.merge.warningCount', { count: warningCount })}</span>
              </span>
            )}
          </div>
        )}
      </div>

      {ready && report && (
        <>
          <section className="space-y-2">
            <div className="flex items-center justify-between gap-2 px-1">
              <h4 className="text-xs font-semibold text-foreground/75">
                {t('profiles.merge.sources')}
              </h4>
              <span className="text-xs text-foreground/65">{sourceSummaryText}</span>
            </div>

            <div className="space-y-2">
              {report.members.map((member) => {
                const discardedCount = member.discarded.length + member.discardedProviders.length
                return (
                  <details
                    key={member.id}
                    className={`group rounded-xl ${CARD_STYLES.GLASS_ITEM_CARD}`}
                  >
                    <summary className="flex cursor-pointer list-none items-center gap-2 rounded-xl px-3.5 py-2.5 text-sm text-foreground transition-colors hover:bg-white/75 dark:hover:bg-white/[0.06] focus-visible:outline-primary [&::-webkit-details-marker]:hidden">
                      <ChevronRight
                        aria-hidden="true"
                        className="h-4 w-4 shrink-0 text-foreground/60 transition-transform group-open:rotate-90"
                      />
                      <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3 gap-y-1">
                        <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                          <span className="break-all font-medium">{member.name}</span>
                          {member.primary && (
                            <span className="rounded-md bg-primary/10 px-1.5 py-0.5 text-[11px] font-medium text-primary">
                              {t('profiles.status.primary')}
                            </span>
                          )}
                          {member.renamed.length > 0 && (
                            <span className="rounded-md bg-default-200/60 px-1.5 py-0.5 text-[11px] text-foreground/75 dark:bg-white/[0.07]">
                              {t('profiles.merge.renamedCount', { count: member.renamed.length })}
                            </span>
                          )}
                          {discardedCount > 0 && (
                            <span className="inline-flex items-center gap-0.5 rounded-md bg-warning/15 px-1.5 py-0.5 text-[11px] font-medium text-warning">
                              <TriangleAlert className="h-3 w-3" />
                              <span>
                                {t('profiles.merge.discardedCount', { count: discardedCount })}
                              </span>
                            </span>
                          )}
                        </span>
                        <span className="text-xs text-foreground/75">
                          {formatCounts(member.nodes.length, member.providers.length)}
                        </span>
                      </span>
                    </summary>

                    <div className="space-y-2.5 border-t border-default-200/45 px-3.5 py-3 text-xs dark:border-white/[0.06]">
                      {member.nodes.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {member.nodes.map((node) => (
                            <span
                              key={node}
                              className="rounded-md border border-default-200/65 bg-default-100/55 px-2 py-0.5 text-xs text-foreground/85 dark:border-white/[0.075] dark:bg-white/[0.045]"
                            >
                              {node}
                            </span>
                          ))}
                        </div>
                      )}

                      {member.providers.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] font-medium text-foreground/65">
                            Provider:
                          </span>
                          {member.providers.map((provider) => (
                            <span
                              key={provider}
                              className="rounded-md border border-primary/25 bg-primary/8 px-2 py-0.5 text-xs text-primary"
                            >
                              {provider}
                            </span>
                          ))}
                        </div>
                      )}

                      {member.renamed.length > 0 && (
                        <div className="space-y-1 text-foreground/75 [overflow-wrap:anywhere]">
                          {member.renamed.map((rename) => (
                            <p key={JSON.stringify([rename.kind, rename.from, rename.to])}>
                              {rename.kind === 'provider' ? 'Provider: ' : ''}
                              {rename.from} → {rename.to}
                            </p>
                          ))}
                        </div>
                      )}

                      {member.discarded.map((node) => (
                        <p
                          key={JSON.stringify([node.name, node.dialerProxy])}
                          className="flex items-start gap-1.5 text-warning [overflow-wrap:anywhere]"
                        >
                          <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          <span>
                            {t('profiles.merge.discarded', {
                              name: node.name,
                              dialer: node.dialerProxy
                            })}
                          </span>
                        </p>
                      ))}

                      {member.discardedProviders.map((provider) => (
                        <p
                          key={JSON.stringify([provider.name, provider.dialerProxy])}
                          className="flex items-start gap-1.5 text-warning [overflow-wrap:anywhere]"
                        >
                          <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          <span>
                            {t('profiles.merge.providerDialerMissing', {
                              name: provider.name,
                              dialer: provider.dialerProxy
                            })}
                          </span>
                        </p>
                      ))}
                    </div>
                  </details>
                )
              })}
            </div>
          </section>

          <section className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-expanded={isTargetsOpen}
                  onClick={() => setTargetsExpanded(!isTargetsOpen)}
                  className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-foreground/75 hover:text-foreground"
                >
                  <ChevronRight
                    aria-hidden="true"
                    className={`h-3.5 w-3.5 transition-transform ${isTargetsOpen ? 'rotate-90' : ''}`}
                  />
                  <span>{t('profiles.merge.targets')}</span>
                </button>
                <HelpTooltip
                  placement="bottom"
                  ariaLabel={t('profiles.merge.targetsHelpLabel')}
                  content={
                    <div className="max-w-80 space-y-2 p-1 text-xs leading-relaxed">
                      <p>{t('profiles.merge.help')}</p>
                      <p>{t('profiles.merge.filtersHelp')}</p>
                      <p>{t('profiles.merge.reportHelp')}</p>
                    </div>
                  }
                />
              </div>

              {isTargetsOpen && (
                <div className="flex items-center gap-1.5">
                  {availableTargets.length > 0 && (
                    <>
                      <Button
                        size="sm"
                        variant="light"
                        radius="full"
                        className="h-7 min-w-0 px-2.5 text-xs text-foreground/75 hover:text-foreground"
                        isDisabled={saving || isValidating || allValidSelected}
                        onPress={selectAllTargets}
                      >
                        {t('profiles.merge.selectAll')}
                      </Button>
                      <Button
                        size="sm"
                        variant="light"
                        radius="full"
                        className="h-7 min-w-0 px-2.5 text-xs text-foreground/75 hover:text-foreground"
                        isDisabled={saving || isValidating || targets.length === 0}
                        onPress={clearTargets}
                      >
                        {t('profiles.merge.clearAll')}
                      </Button>
                    </>
                  )}
                  <Button
                    size="sm"
                    color="primary"
                    radius="full"
                    className="h-7 px-3 text-xs font-medium"
                    isLoading={saving}
                    isDisabled={!changed || isValidating}
                    onPress={save}
                  >
                    {t('profiles.merge.apply')}
                  </Button>
                </div>
              )}
            </div>

            {isTargetsOpen && (
              <div className={`border ${CARD_STYLES.ROUNDED} ${CARD_STYLES.INACTIVE} p-3 space-y-2.5`}>
                {availableTargets.length > 0 ? (
                  <div
                    className="flex flex-wrap gap-2"
                    role="group"
                    aria-label={t('profiles.merge.targets')}
                  >
                    {availableTargets.map((name) => {
                      const selected = targetSet.has(name)
                      const isMissing = missingTargetSet.has(name)
                      const applied = appliedTargetMap.get(name)
                      const addedTotal = applied ? applied.addedNodes + applied.addedProviders : 0
                      return (
                        <button
                          key={name}
                          type="button"
                          aria-pressed={selected}
                          disabled={saving || isValidating}
                          onClick={() => toggleTarget(name)}
                          className={`inline-flex max-w-full cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-55 ${
                            isMissing && selected
                              ? 'border-warning/40 bg-warning/12 text-warning'
                              : selected
                                ? 'border-primary/35 bg-primary/12 text-primary dark:bg-primary/18'
                                : 'border-default-200/70 bg-white/60 text-foreground/80 hover:border-default-300/80 hover:bg-white/90 hover:text-foreground dark:border-white/[0.08] dark:bg-white/[0.045] dark:hover:border-white/[0.14] dark:hover:bg-white/[0.08]'
                          }`}
                        >
                          {isMissing && selected ? (
                            <TriangleAlert className="h-3.5 w-3.5 shrink-0" />
                          ) : selected ? (
                            <Check className="h-3.5 w-3.5 shrink-0" />
                          ) : null}
                          <span className="truncate">{name}</span>
                          {selected && addedTotal > 0 && (
                            <span className="rounded-full bg-primary/15 px-1.5 py-0.2 text-[11px] font-semibold text-primary">
                              +{addedTotal}
                            </span>
                          )}
                        </button>
                      )
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-foreground/65">
                    {t('profiles.merge.noAvailableTargets')}
                  </p>
                )}

                {report.missingTargets.length > 0 && (
                  <p role="alert" className="flex items-start gap-1.5 text-xs text-warning break-all">
                    <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>
                      {t('profiles.merge.missingTargets', {
                        names: report.missingTargets.join('、')
                      })}
                    </span>
                  </p>
                )}

                {cycleTargets.map((target) => (
                  <p
                    key={target.name}
                    className="flex items-start gap-1.5 text-xs text-warning [overflow-wrap:anywhere]"
                  >
                    <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>
                      {target.name}:{' '}
                      {t('profiles.merge.cycle', {
                        names: [...target.skippedNodes, ...target.skippedProviders].join('、')
                      })}
                    </span>
                  </p>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  )
}
