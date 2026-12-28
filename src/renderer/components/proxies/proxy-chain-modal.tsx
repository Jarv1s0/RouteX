import {
  Button,
  Dropdown,
  DropdownItem,
  DropdownMenu,
  DropdownTrigger,
  Input,
  ModalBody,
  Select,
  SelectItem
} from '@heroui/react'
import React, { useState, useMemo, useCallback, useEffect } from 'react'
import { ArrowRight, ChevronDown, Eye, Link, Pencil, Plus, Trash2, Unlink } from 'lucide-react'
import clsx from 'clsx'
import ChainPreviewPanel from './chain-preview-panel'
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

type ModalView = 'list' | 'edit' | 'preview'

const ProxyChainModal: React.FC<Props> = ({ onClose }) => {
  const { t } = useI18n()
  const { groups = [] } = useGroups()
  const [chains, setChains] = useState<ChainItem[]>([])
  const [saving, setSaving] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<ChainItem | null>(null)
  const [previewChainId, setPreviewChainId] = useState<string | null>(null)
  const [editingChain, setEditingChain] = useState<ChainItem | null>(null)
  const [view, setView] = useState<ModalView>('list')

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

  const selectedPreviewChain = useMemo(() => {
    if (chains.length === 0) return null
    if (previewChainId) {
      return chains.find((c) => c.id === previewChainId) ?? chains[0]
    }
    return chains[0]
  }, [chains, previewChainId])

  const isEditing = view === 'edit'
  const isPreview = view === 'preview' && Boolean(selectedPreviewChain)

  // 打开预览
  const openPreview = useCallback((chainId?: string) => {
    setPreviewChainId(chainId ?? null)
    setView('preview')
  }, [])

  const closePreview = useCallback(() => {
    setView('list')
    setPreviewChainId(null)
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
    setView('edit')
  }, [])

  const closeEditor = useCallback(() => {
    setView('list')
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
      setView('list')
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
      <BaseModal size="xl" maxWidthPx={600} contentClassName="overflow-hidden" onClose={onClose}>
        <BaseModalHeader
          variant="compact"
          className="px-4 pt-3 pb-2"
          title={
            <div className="flex items-center gap-2">
              <Link className="w-4 h-4 text-primary shrink-0" />
              <span className="text-[15px] font-bold">
                {isEditing
                  ? editingChain
                    ? t('proxyChains.edit')
                    : t('proxyChains.create')
                  : isPreview
                    ? t('proxyChains.preview')
                    : t('proxyChains.manage')}
              </span>
              {!isEditing && !isPreview && chains.length > 0 && (
                <span className="text-xs font-medium text-foreground/60 bg-default-100 dark:bg-white/[0.06] px-2 py-0.5 rounded-full">
                  {chains.length}
                </span>
              )}
            </div>
          }
          subtitle={isEditing ? t('proxyChains.editHelp') : undefined}
          actions={
            isPreview && selectedPreviewChain ? (
              chains.length > 1 ? (
                <Dropdown
                  classNames={{
                    ...CARD_STYLES.GLASS_DROPDOWN,
                    content: `${CARD_STYLES.GLASS_DROPDOWN.content} !min-w-[120px] p-1`
                  }}
                  placement="bottom-end"
                >
                  <DropdownTrigger>
                    <button
                      type="button"
                      aria-label={t('proxyChains.selectChain')}
                      className={`${CARD_STYLES.TOPBAR_CAPSULE} !h-7 gap-1.5 pl-2.5 pr-2 max-w-[180px] cursor-pointer select-none active:scale-[0.98] motion-reduce:transform-none`}
                    >
                      <span className="text-xs font-medium text-foreground truncate">
                        {selectedPreviewChain.name}
                      </span>
                      <ChevronDown
                        className="w-3.5 h-3.5 shrink-0 text-foreground/45"
                        strokeWidth={2}
                      />
                    </button>
                  </DropdownTrigger>
                  <DropdownMenu
                    aria-label={t('proxyChains.selectChain')}
                    className="min-w-0 p-0"
                    itemClasses={{
                      base: 'rounded-xl px-2.5 py-1.5 text-xs'
                    }}
                    selectionMode="single"
                    disallowEmptySelection
                    selectedKeys={new Set([selectedPreviewChain.id])}
                    onAction={(key) => {
                      setPreviewChainId(String(key))
                    }}
                  >
                    {chains.map((chain) => (
                      <DropdownItem key={chain.id} textValue={chain.name}>
                        {chain.name}
                      </DropdownItem>
                    ))}
                  </DropdownMenu>
                </Dropdown>
              ) : (
                <span
                  className="max-w-[180px] truncate rounded-full bg-default-100 px-2.5 py-1 text-xs font-medium text-foreground/75 dark:bg-white/[0.06]"
                  title={selectedPreviewChain.name}
                >
                  {selectedPreviewChain.name}
                </span>
              )
            ) : undefined
          }
          onClose={isEditing ? closeEditor : isPreview ? closePreview : onClose}
        />
        <ModalBody
          className={clsx(
            'px-4 pt-1 max-h-[65vh] overflow-y-auto',
            !isEditing && !isPreview && chains.length === 0 ? 'pb-5' : 'pb-2'
          )}
        >
          {isPreview && selectedPreviewChain ? (
            <ChainPreviewPanel chain={selectedPreviewChain} />
          ) : isEditing ? (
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
                <div className="flex flex-col items-center gap-3.5 py-4">
                  <EmptyState
                    compact
                    icon={<Unlink className="w-6 h-6" />}
                    title={t('proxyChains.emptyTitle')}
                    description={t('proxyChains.emptyDescription')}
                  />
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
                        'group flex items-center gap-2.5 rounded-2xl border px-3 py-2.5 transition-[background-color,border-color,box-shadow,opacity] duration-150',
                        'bg-white/80 border-black/[0.065] shadow-[inset_0_1px_0_rgba(255,255,255,0.85),0_1px_3px_rgba(15,23,42,0.03)]',
                        'hover:bg-white hover:border-black/[0.11] hover:shadow-[0_4px_14px_rgba(15,23,42,0.06)]',
                        'dark:bg-[#191D25]/88 dark:border-white/[0.07] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.045),0_2px_8px_rgba(0,0,0,0.26)]',
                        'dark:hover:bg-[#1F242E]/95 dark:hover:border-white/[0.12]',
                        !isEnabled && 'opacity-65'
                      )}
                    >
                      <div
                        className={clsx(
                          'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition-colors duration-150',
                          isEnabled
                            ? 'bg-primary/10 text-primary border-primary/15'
                            : 'bg-default-100/80 text-foreground/45 border-black/[0.05] dark:bg-white/[0.05] dark:border-white/[0.06]'
                        )}
                      >
                        <Link className="w-3.5 h-3.5" strokeWidth={2} />
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            className="min-w-0 max-w-[120px] truncate text-[13.5px] font-semibold text-foreground"
                            title={chain.name}
                          >
                            {chain.name}
                          </span>
                          <div className="flex min-w-0 items-center gap-1 text-[11.5px]">
                            <span
                              className="inline-flex min-w-0 max-w-[130px] items-center gap-1 rounded-md border border-violet-500/15 bg-violet-500/[0.07] px-1.5 py-0.5 font-medium text-foreground/85"
                              title={chain.dialerProxy}
                            >
                              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-violet-500" />
                              <span className="truncate">{chain.dialerProxy}</span>
                            </span>
                            <ArrowRight
                              className="h-3 w-3 shrink-0 text-foreground/35"
                              strokeWidth={2}
                            />
                            <span
                              className="inline-flex min-w-0 max-w-[130px] items-center gap-1 rounded-md border border-orange-500/15 bg-orange-500/[0.07] px-1.5 py-0.5 font-medium text-foreground/85"
                              title={chain.targetProxy}
                            >
                              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-orange-500" />
                              <span className="truncate">{chain.targetProxy}</span>
                            </span>
                          </div>
                        </div>

                        {appliedGroups.length > 0 && (
                          <div className="mt-1 flex min-w-0 items-center">
                            <span
                              className="inline-flex max-w-full items-center rounded-md border border-emerald-500/15 bg-emerald-500/8 px-1.5 py-0.5 text-[10.5px] font-medium text-emerald-700 dark:text-emerald-300 truncate"
                              title={appliedGroups.join('、')}
                            >
                              {appliedGroups.join(' · ')}
                            </span>
                          </div>
                        )}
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
        {isPreview && selectedPreviewChain ? (
          <SecondaryModalFooter
            className="px-4 pt-2 pb-3"
            cancelText={t('common.back')}
            onCancel={closePreview}
            confirmText={t('common.edit')}
            confirmStartContent={<Pencil className="w-3.5 h-3.5" />}
            onConfirm={() => openEditor(selectedPreviewChain)}
          />
        ) : isEditing ? (
          <SecondaryModalFooter
            className="px-4 pt-2 pb-3"
            cancelText={t('common.cancel')}
            onCancel={closeEditor}
            confirmText={t('common.save')}
            confirmLoading={saving}
            confirmDisabled={!chainName.trim() || !targetProxy || !dialerProxy}
            onConfirm={() => void handleSave()}
          />
        ) : chains.length > 0 ? (
          <SecondaryModalFooter
            className="px-4 pt-2 pb-3"
            extraActions={
              <>
                <Button
                  size="sm"
                  variant="flat"
                  radius="lg"
                  startContent={<Eye className="w-3.5 h-3.5" />}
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
        ) : null}
      </BaseModal>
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
