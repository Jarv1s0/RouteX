import { ModalBody, ModalFooter, Button, Input, Select, SelectItem } from '@heroui/react'
import React, { useState, useMemo, useCallback, useEffect } from 'react'
import { Eye, Link, Pencil, Plus, Trash2, Unlink } from 'lucide-react'
import ChainPreviewModal from './chain-preview-modal'
import {
  getAllChains,
  addChainItem,
  updateChainItem,
  removeChainItem
} from '@renderer/utils/chains-ipc'
import { useGroups } from '@renderer/hooks/use-groups'
import BaseModal, { BaseModalHeader } from '@renderer/components/base/base-modal'
import EmptyState from '@renderer/components/base/empty-state'
import ModalFormField from '@renderer/components/base/modal-form-field'
import { restartCoreInBackground } from '@renderer/utils/core-restart'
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
  const [loading, setLoading] = useState(false)
  const [showPreview, setShowPreview] = useState(false)
  const [editingChain, setEditingChain] = useState<ChainItem | null>(null)
  const [isEditing, setIsEditing] = useState(false)

  // 编辑表单状态
  const [chainName, setChainName] = useState('')
  const [dialerProxy, setDialerProxy] = useState('')
  const [targetProxy, setTargetProxy] = useState('')
  const [targetGroups, setTargetGroups] = useState<Set<string>>(new Set())

  // 加载链列表
  const loadChains = useCallback(async () => {
    try {
      const list = await getAllChains()
      setChains(list)
    } catch (e) {
      console.error('Failed to load chains:', e)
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
    setLoading(true)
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
      setIsEditing(false) // 关闭编辑器
      restartCoreInBackground(t('proxyChains.applyFailed'))
    } catch (e) {
      console.error('Failed to save chain:', e)
    } finally {
      setLoading(false)
    }
  }, [chainName, dialerProxy, targetProxy, targetGroups, editingChain, loadChains, setIsEditing, t])

  // 删除链
  const handleDelete = useCallback(
    async (id: string) => {
      setLoading(true)
      try {
        await removeChainItem(id)
        await loadChains()
        restartCoreInBackground(t('proxyChains.applyFailed'))
      } catch (e) {
        console.error('Failed to delete chain:', e)
      } finally {
        setLoading(false)
      }
    },
    [loadChains, t]
  )

  // 切换启用状态
  const handleToggle = useCallback(
    async (chain: ChainItem, enabled: boolean) => {
      setLoading(true)
      try {
        await updateChainItem({ ...chain, enabled })
        await loadChains()
        restartCoreInBackground(t('proxyChains.applyFailed'))
      } catch (e) {
        console.error('Failed to toggle chain:', e)
      } finally {
        setLoading(false)
      }
    },
    [loadChains, t]
  )

  return (
    <>
      <BaseModal
        size="2xl"
        maxWidthPx={900}
        contentClassName="overflow-hidden"
        onClose={onClose}
      >
        <BaseModalHeader
          title={
            isEditing
              ? editingChain
                ? t('proxyChains.edit')
                : t('proxyChains.create')
              : t('proxyChains.manage')
          }
          subtitle={
            isEditing
              ? t('proxyChains.editHelp')
              : t('proxyChains.manageHelp', {
                  count:
                    chains.length > 0
                      ? t('proxyChains.countSuffix', { count: chains.length })
                      : ''
                })
          }
          onClose={isEditing ? closeEditor : onClose}
        />
        <ModalBody className="px-6 py-2">
          {isEditing ? (
            <div className="flex flex-col gap-3">
              <ModalFormField label={t('proxyChains.name')}>
                <Input
                  size="sm"
                  placeholder={t('proxyChains.namePlaceholder')}
                  value={chainName}
                  classNames={CARD_STYLES.FORM_INPUT}
                  onValueChange={setChainName}
                />
              </ModalFormField>

              <ModalFormField label={t('proxyChains.dialer')}>
                <Select
                  size="sm"
                  placeholder={t('proxyChains.dialerPlaceholder')}
                  selectedKeys={dialerProxy ? new Set([dialerProxy]) : new Set()}
                  classNames={CARD_STYLES.FORM_SELECT}
                  onSelectionChange={(keys) => setDialerProxy(Array.from(keys)[0] as string)}
                >
                  {allProxies.map((p) => (
                    <SelectItem key={p}>{p}</SelectItem>
                  ))}
                </Select>
              </ModalFormField>

              <ModalFormField label={t('proxyChains.target')}>
                <Select
                  size="sm"
                  placeholder={t('proxyChains.targetPlaceholder')}
                  selectedKeys={targetProxy ? new Set([targetProxy]) : new Set()}
                  classNames={CARD_STYLES.FORM_SELECT}
                  onSelectionChange={(keys) => setTargetProxy(Array.from(keys)[0] as string)}
                >
                  {allProxies.map((p) => (
                    <SelectItem key={p}>{p}</SelectItem>
                  ))}
                </Select>
              </ModalFormField>

              <ModalFormField label={t('proxyChains.targetGroups')}>
                <Select
                  size="sm"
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
                        'data-[selected=true]:font-bold',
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
            <div className="flex flex-col gap-2">
              {chains.length === 0 ? (
                <div className="py-6">
                  <EmptyState
                    icon={<Unlink />}
                    title={t('proxyChains.emptyTitle')}
                    description={t('proxyChains.emptyDescription')}
                  />
                </div>
              ) : (
                chains.map((chain) => (
                  <div
                    key={chain.id}
                    className={`group flex items-center gap-3 p-3 ${CARD_STYLES.MODAL_ITEM_CARD} transition-[background-color,border-color,box-shadow] duration-200 hover:bg-white hover:border-default-300/90 hover:shadow-md dark:hover:bg-white/[0.07] dark:hover:border-white/18`}
                  >
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                      <Link className="text-lg" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium text-foreground/90 group-hover:text-foreground transition-colors break-all">
                        {chain.name}
                      </div>
                      <div className="mt-0.5 text-xs text-foreground/70 group-hover:text-foreground/85 transition-colors break-all">
                        {chain.dialerProxy} → {chain.targetProxy}
                        {chain.targetGroups &&
                          chain.targetGroups.length > 0 &&
                          ` · ${chain.targetGroups.join('、')}`}
                      </div>
                    </div>
                    <div className="ml-auto flex items-center gap-2 shrink-0">
                      <AppSwitch
                        size="sm"
                        isSelected={chain.enabled !== false}
                        color="primary"
                        onValueChange={(v) => handleToggle(chain, v)}
                      />
                      <Button
                        size="sm"
                        variant="flat"
                        color="primary"
                        className="min-w-14 px-3 text-xs font-medium"
                        startContent={<Pencil />}
                        onPress={() => openEditor(chain)}
                      >
                        {t('common.edit')}
                      </Button>
                      <Button
                        size="sm"
                        variant="light"
                        color="danger"
                        isIconOnly
                        isLoading={loading}
                        onPress={() => handleDelete(chain.id)}
                      >
                        <Trash2 className="text-xl" />
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </ModalBody>
        <ModalFooter className="px-6 pt-2 pb-3 gap-2">
          {isEditing ? (
            <>
              <Button
                size="sm"
                variant="flat"
                radius="lg"
                onPress={closeEditor}
                className="h-8 px-4 font-medium text-foreground/80"
              >
                {t('common.cancel')}
              </Button>
              <Button
                size="sm"
                color="primary"
                radius="lg"
                className="h-8 px-5 font-medium shadow-sm"
                isLoading={loading}
                isDisabled={!chainName.trim() || !targetProxy || !dialerProxy}
                onPress={handleSave}
              >
                {t('common.save')}
              </Button>
            </>
          ) : (
            <div className="flex w-full justify-end gap-2">
              <Button
                size="sm"
                variant="flat"
                radius="lg"
                startContent={<Eye className="text-lg" />}
                isDisabled={chains.length === 0}
                onPress={() => setShowPreview(true)}
                className="h-8 px-4 font-medium"
              >
                {t('proxyChains.preview')}
              </Button>
              <Button
                size="sm"
                color="primary"
                radius="lg"
                className="h-8 px-5 font-medium shadow-sm"
                startContent={<Plus />}
                onPress={() => openEditor()}
              >
                {t('proxyChains.create')}
              </Button>
            </div>
          )}
        </ModalFooter>
      </BaseModal>
      {showPreview && <ChainPreviewModal chains={chains} onClose={() => setShowPreview(false)} />}
    </>
  )
}

// 可拖拽的前置节点项

export default ProxyChainModal
