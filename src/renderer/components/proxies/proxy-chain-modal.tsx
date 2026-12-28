import { ModalBody, Button, Input, Select, SelectItem } from '@heroui/react'
import React, { useState, useMemo, useCallback, useEffect } from 'react'
import { ArrowRight, Eye, Link, Pencil, Plus, Trash2, Unlink } from 'lucide-react'
import clsx from 'clsx'
import ChainPreviewModal from './chain-preview-modal'
import {
  getAllChains,
  addChainItem,
  updateChainItem,
  removeChainItem
} from '@renderer/api/chains'
import { useGroups } from '@renderer/hooks/use-groups'
import BaseModal, { BaseModalHeader } from '@renderer/components/base/base-modal'
import ConfirmModal from '@renderer/components/base/base-confirm'
import EmptyState from '@renderer/components/base/empty-state'
import ModalFormField from '@renderer/components/base/modal-form-field'
import SecondaryModalFooter, {
  SECONDARY_MODAL_ACTION_CLASSNAMES
} from '@renderer/components/base/secondary-modal-footer'
import { restartCoreInBackground } from '@renderer/utils/core-restart'
import { notifyError } from '@renderer/utils/notify'
import { useI18n } from '@renderer/i18n'
import { CHAIN_BASE_TARGETS } from '@renderer/utils/rule-targets'
import { CARD_STYLES } from '@renderer/utils/card-styles'
import AppSwitch from '@renderer/components/base/app-switch'

interface Props {
  onClose: () => void
}

const ProxyChainModal: React.FC<Props> = ({ onClose }) => {
  const { t } = useI18n()
  const { groups = [] } = useGroups()
  const [chains, setChains] = useState<ChainItem[]>([])
  const [saving, setSaving] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<ChainItem | null>(null)
  const [previewChainId, setPreviewChainId] = useState<string | null>(null)
  const [showPreview, setShowPreview] = useState(false)
  const [editingChain, setEditingChain] = useState<ChainItem | null>(null)
  const [isEditing, setIsEditing] = useState(false)

  // 编辑表单状态
  const [chainName, setChainName] = useState('')
  const [dialerProxy, setDialerProxy] = useState('')
  const [targetProxy, setTargetProxy] = useState('')
  const [targetGroups, setTargetGroups] = useState<Set<string>>(() => new Set())

  // 加载链列表
  const loadChains = useCallback(async () => {
    try {
      const list = await getAllChains()
      setChains(list)
    } catch (e) {
      notifyError(e)
    }
  }, [])

  useEffect(() => {
    loadChains()
  }, [loadChains])

  // 所有可用的节点和组名称
  const allProxies = useMemo(() => {
    const proxies: string[] = [...CHAIN_BASE_TARGETS]
    groups.forEach((g) => {
      if (!proxies.includes(g.name)) proxies.push(g.name)
      g.all?.forEach((p) => {
        if (!proxies.includes(p.name)) proxies.push(p.name)
      })
    })
    return proxies
  }, [groups])

  // 可用的策略组
  const availableGroups = useMemo(() => {
    return groups.filter((g) => g.name !== 'GLOBAL').map((g) => g.name)
  }, [groups])

  // 打开预览
  const openPreview = useCallback((chainId?: string) => {
    setPreviewChainId(chainId ?? null)
    setShowPreview(true)
  }, [])

  // 开始编辑/新建
  const openEditor = useCallback((chain?: ChainItem) => {
    if (chain) {
      setEditingChain(chain)
      setChainName(chain.name)
      setDialerProxy(chain.dialerProxy)
      setTargetProxy(chain.targetProxy)
      setTargetGroups(new Set(chain.targetGroups || []))
    } else {
      setEditingChain(null)
      setChainName('')
      setDialerProxy('')
      setTargetProxy('')
      setTargetGroups(new Set())
    }
    setIsEditing(true)
  }, [])

  const closeEditor = useCallback(() => {
    setIsEditing(false)
    setEditingChain(null)
  }, [])

  // 保存链
  const handleSave = useCallback(async () => {
    if (!chainName.trim() || !targetProxy || !dialerProxy) {
      return
    }
    setSaving(true)
    try {
      const item: Partial<ChainItem> = {
        name: chainName.trim(),
        dialerProxy,
        targetProxy,
        targetGroups: Array.from(targetGroups)
      }
      if (editingChain) {
        await updateChainItem({ ...editingChain, ...item } as ChainItem)
      } else {
        await addChainItem(item)
      }
      await loadChains()
      setEditingChain(null)
      setIsEditing(false)
      restartCoreInBackground(t('proxyChains.applyFailed'))
    } catch (e) {
      notifyError(e)
    } finally {
      setSaving(false)
    }
  }, [chainName, dialerProxy, targetProxy, targetGroups, editingChain, loadChains, t])

  // 删除链
  const handleDelete = useCallback(
    async (id: string) => {
      setBusyId(id)
      try {
        await removeChainItem(id)
        await loadChains()
        restartCoreInBackground(t('proxyChains.applyFailed'))
      } catch (e) {
        notifyError(e)
      } finally {
        setBusyId(null)
      }
    },
    [loadChains, t]
  )

  // 切换启用状态
  const handleToggle = useCallback(
    async (chain: ChainItem, enabled: boolean) => {
      setBusyId(chain.id)
      try {
        await updateChainItem({ ...chain, enabled })
        await loadChains()
        restartCoreInBackground(t('proxyChains.applyFailed'))
      } catch (e) {
        notifyError(e)
      } finally {
        setBusyId(null)
      }
    },
    [loadChains, t]
  )

  return (
    <>
      <BaseModal
        size="2xl"
        maxWidthPx={800}
        contentClassName="overflow-hidden"
        onClose={onClose}
      >
        <BaseModalHeader
          title={
            <div className="flex items-center gap-2">
              <Link className="w-[18px] h-[18px] text-primary shrink-0" />
              <span className="font-bold">
                {isEditing
                  ? editingChain
                    ? t('proxyChains.edit')
                    : t('proxyChains.create')
                  : t('proxyChains.manage')}
              </span>
              {!isEditing && chains.length > 0 && (
                <span className="text-xs font-medium text-foreground/60 bg-default-100 dark:bg-white/[0.06] px-2 py-0.5 rounded-full">
                  {chains.length}
                </span>
              )}
            </div>
          }
          subtitle={isEditing ? t('proxyChains.editHelp') : undefined}
          onClose={isEditing ? closeEditor : onClose}
        />
        <ModalBody className="px-6 py-2 max-h-[65vh] overflow-y-auto">
          {isEditing ? (
            <div className="flex flex-col gap-3.5 py-1">
              <ModalFormField label={t('proxyChains.name')}>
                <Input
                  size="sm"
                  placeholder={t('proxyChains.namePlaceholder')}
                  value={chainName}
                  classNames={CARD_STYLES.FORM_INPUT}
                  onValueChange={setChainName}
                />
              </ModalFormField>

              <div className="rounded-2xl border border-black/[0.06] dark:border-white/[0.07] bg-default-100/45 dark:bg-[#141820]/75 p-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-end gap-2.5">
                  <ModalFormField
                    label={
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-violet-500" />
                        {t('proxyChains.dialer')}
                      </span>
                    }
                  >
                    <Select
                      size="sm"
                      aria-label={t('proxyChains.dialer')}
                      placeholder={t('proxyChains.dialerPlaceholder')}
                      selectedKeys={dialerProxy ? new Set([dialerProxy]) : new Set()}
                      classNames={CARD_STYLES.FORM_SELECT}
                      onSelectionChange={(keys) => {
                        const selected = Array.from(keys)[0] as string | undefined
                        setDialerProxy(selected ?? '')
                      }}
                    >
                      {allProxies.map((p) => (
                        <SelectItem key={p}>{p}</SelectItem>
                      ))}
                    </Select>
                  </ModalFormField>

                  <div className="hidden sm:flex h-9 items-center justify-center px-0.5">
                    <div className="flex h-6 w-6 items-center justify-center rounded-full border border-black/[0.07] bg-white/85 text-foreground/45 dark:border-white/[0.08] dark:bg-[#1E232D] dark:text-foreground/55">
                      <ArrowRight className="w-3.5 h-3.5" strokeWidth={2} />
                    </div>
                  </div>

                  <ModalFormField
                    label={
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-orange-500" />
                        {t('proxyChains.target')}
                      </span>
                    }
                  >
                    <Select
                      size="sm"
                      aria-label={t('proxyChains.target')}
                      placeholder={t('proxyChains.targetPlaceholder')}
                      selectedKeys={targetProxy ? new Set([targetProxy]) : new Set()}
                      classNames={CARD_STYLES.FORM_SELECT}
                      onSelectionChange={(keys) => {
                        const selected = Array.from(keys)[0] as string | undefined
                        setTargetProxy(selected ?? '')
                      }}
                    >
                      {allProxies.map((p) => (
                        <SelectItem key={p}>{p}</SelectItem>
                      ))}
                    </Select>
                  </ModalFormField>
                </div>
              </div>

              <ModalFormField label={t('proxyChains.targetGroups')}>
                <Select
                  size="sm"
                  aria-label={t('proxyChains.targetGroups')}
                  placeholder={t('proxyChains.targetGroupsPlaceholder')}
                  selectionMode="multiple"
                  selectedKeys={targetGroups}
                  classNames={CARD_STYLES.FORM_SELECT}
                  onSelectionChange={(keys) => setTargetGroups(keys as Set<string>)}
                  color="primary"
                  listboxProps={{
                    itemClasses: {
                      base: [
                        'data-[selected=true]:bg-primary/10',
                        'data-[selected=true]:text-primary',
                        'data-[selected=true]:font-semibold',
                        'data-[hover=true]:bg-default-100'
                      ]
                    }
                  }}
                >
                  {availableGroups.map((g) => (
                    <SelectItem key={g}>{g}</SelectItem>
                  ))}
                </Select>
              </ModalFormField>
            </div>
          ) : (
            <div className="flex flex-col gap-2 py-0.5">
              {chains.length === 0 ? (
                <div className="py-8">
                  <EmptyState
                    icon={<Unlink />}
                    title={t('proxyChains.emptyTitle')}
                    description={t('proxyChains.emptyDescription')}
                  />
                </div>
              ) : (
                chains.map((chain) => {
                  const isEnabled = chain.enabled !== false
                  const isRowBusy = busyId === chain.id
                  const appliedGroups = chain.targetGroups ?? []

                  return (
                    <div
                      key={chain.id}
                      className={clsx(
                        'group flex items-center gap-3 rounded-2xl border px-3.5 py-3 transition-[background-color,border-color,box-shadow,opacity] duration-150',
                        'bg-white/80 border-black/[0.065] shadow-[inset_0_1px_0_rgba(255,255,255,0.85),0_1px_3px_rgba(15,23,42,0.03)]',
                        'hover:bg-white hover:border-black/[0.11] hover:shadow-[0_4px_14px_rgba(15,23,42,0.06)]',
                        'dark:bg-[#191D25]/88 dark:border-white/[0.07] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.045),0_2px_8px_rgba(0,0,0,0.26)]',
                        'dark:hover:bg-[#1F242E]/95 dark:hover:border-white/[0.12]',
                        !isEnabled && 'opacity-65'
                      )}
                    >
                      <div
                        className={clsx(
                          'flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border transition-colors duration-150',
                          isEnabled
                            ? 'bg-primary/10 text-primary border-primary/15'
                            : 'bg-default-100/80 text-foreground/45 border-black/[0.05] dark:bg-white/[0.05] dark:border-white/[0.06]'
                        )}
                      >
                        <Link className="w-4 h-4" strokeWidth={2} />
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="text-[13.5px] font-semibold text-foreground truncate"
                            title={chain.name}
                          >
                            {chain.name}
                          </span>
                          {appliedGroups.length > 0 && (
                            <span
                              className="inline-flex max-w-[180px] shrink-0 items-center rounded-md border border-emerald-500/15 bg-emerald-500/8 px-1.5 py-0.5 text-[10.5px] font-medium text-emerald-700 dark:text-emerald-300 truncate"
                              title={appliedGroups.join('、')}
                            >
                              {appliedGroups.join(' · ')}
                            </span>
                          )}
                        </div>

                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11.5px]">
                          <span
                            className="inline-flex max-w-[200px] items-center gap-1.5 rounded-md border border-violet-500/15 bg-violet-500/[0.07] px-2 py-0.5 font-medium text-foreground/85"
                            title={chain.dialerProxy}
                          >
                            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-violet-500" />
                            <span className="truncate">{chain.dialerProxy}</span>
                          </span>
                          <ArrowRight
                            className="w-3 h-3 shrink-0 text-foreground/35"
                            strokeWidth={2}
                          />
                          <span
                            className="inline-flex max-w-[200px] items-center gap-1.5 rounded-md border border-orange-500/15 bg-orange-500/[0.07] px-2 py-0.5 font-medium text-foreground/85"
                            title={chain.targetProxy}
                          >
                            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-orange-500" />
                            <span className="truncate">{chain.targetProxy}</span>
                          </span>
                        </div>
                      </div>

                      <div className="ml-auto flex items-center gap-1 shrink-0">
                        <div className="mr-1.5 flex items-center">
                          <AppSwitch
                            size="sm"
                            isSelected={isEnabled}
                            isDisabled={isRowBusy}
                            color="primary"
                            aria-label={chain.name}
                            onValueChange={(v) => void handleToggle(chain, v)}
                          />
                        </div>
                        <Button
                          size="sm"
                          variant="light"
                          isIconOnly
                          radius="lg"
                          aria-label={t('proxyChains.preview')}
                          title={t('proxyChains.preview')}
                          className="h-7 w-7 min-w-7 text-foreground/55 hover:text-foreground hover:bg-black/[0.05] dark:hover:bg-white/[0.08]"
                          onPress={() => openPreview(chain.id)}
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          variant="light"
                          isIconOnly
                          radius="lg"
                          aria-label={t('common.edit')}
                          title={t('common.edit')}
                          className="h-7 w-7 min-w-7 text-foreground/55 hover:text-primary hover:bg-primary/10"
                          onPress={() => openEditor(chain)}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          variant="light"
                          color="danger"
                          isIconOnly
                          radius="lg"
                          aria-label={t('common.delete')}
                          title={t('common.delete')}
                          isLoading={isRowBusy}
                          className="h-7 w-7 min-w-7 text-foreground/45 hover:text-danger hover:bg-danger/10"
                          onPress={() => setDeleteTarget(chain)}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </div>
                  )
                })
              )}
            </div>
          )}
        </ModalBody>
        {isEditing ? (
          <SecondaryModalFooter
            cancelText={t('common.cancel')}
            onCancel={closeEditor}
            confirmText={t('common.save')}
            confirmLoading={saving}
            confirmDisabled={!chainName.trim() || !targetProxy || !dialerProxy}
            onConfirm={() => void handleSave()}
          />
        ) : (
          <SecondaryModalFooter
            extraActions={
              <>
                <Button
                  size="sm"
                  variant="flat"
                  radius="lg"
                  startContent={<Eye className="w-3.5 h-3.5" />}
                  isDisabled={chains.length === 0}
                  onPress={() => openPreview()}
                  className="h-8 px-3.5 font-medium text-foreground/80"
                >
                  {t('proxyChains.preview')}
                </Button>
                <Button
                  size="sm"
                  color="primary"
                  radius="lg"
                  className={SECONDARY_MODAL_ACTION_CLASSNAMES.confirm}
                  startContent={<Plus className="w-4 h-4" />}
                  onPress={() => openEditor()}
                >
                  {t('proxyChains.create')}
                </Button>
              </>
            }
          />
        )}
      </BaseModal>
      {showPreview && (
        <ChainPreviewModal
          chains={chains}
          initialChainId={previewChainId ?? undefined}
          onClose={() => {
            setShowPreview(false)
            setPreviewChainId(null)
          }}
        />
      )}
      {deleteTarget && (
        <ConfirmModal
          title={t('proxyChains.confirmDeleteTitle')}
          description={t('proxyChains.confirmDeleteDescription', { name: deleteTarget.name })}
          confirmText={t('common.delete')}
          confirmColor="danger"
          onChange={(open) => {
            if (!open) setDeleteTarget(null)
          }}
          onConfirm={() => handleDelete(deleteTarget.id)}
        />
      )}
    </>
  )
}

export default ProxyChainModal
