import { Button, ModalBody, ModalFooter, Spinner, Tab, Tabs } from '@heroui/react'
import React, { useEffect, useRef, useState } from 'react'
import AppSwitch from '@renderer/components/base/app-switch'
import { BaseEditor } from '@renderer/components/base/base-editor-lazy'
import BaseModal, { BaseModalHeader } from '@renderer/components/base/base-modal'
import type { Language } from '@renderer/components/base/base-editor.shared'
import ConfirmModal from '@renderer/components/base/base-confirm'
import { MODAL_SECTION_TABS_CLASSNAMES } from '@renderer/components/base/modal-setting-section'
import { useI18n } from '@renderer/i18n'
import { notifyError } from '@renderer/utils/notify'

export interface EditorDiffSource {
  key: string
  label: string
  value: string
  originalLabel?: string
}

interface BaseEditorModalProps {
  title: React.ReactNode
  subtitle?: React.ReactNode
  headerExtra?: React.ReactNode
  language: Language
  yamlMode?: 'auto' | 'config' | 'merge'
  initialValue?: string
  loadContent?: () => Promise<string>
  readOnly?: boolean
  enableDiff?: boolean
  diffSources?: EditorDiffSource[]
  diffModifiedLabel?: string
  confirmUnsaved?: boolean
  requireModifiedToSave?: boolean
  confirmText?: string
  cancelText?: string
  saveFailedTitle?: string
  onSave?: (value: string) => Promise<boolean | void> | boolean | void
  onClose: () => void
  footerLeftExtra?: React.ReactNode
  footerRightExtra?:
    | React.ReactNode
    | ((context: { value: string; isLoading: boolean }) => React.ReactNode)
  bodyWrapper?: (editor: React.ReactNode, currentValue: string, isLoading: boolean) => React.ReactNode
  bodyClassName?: string
  isDismissable?: boolean
  isKeyboardDismissDisabled?: boolean
}

const BaseEditorModal: React.FC<BaseEditorModalProps> = ({
  title,
  subtitle,
  headerExtra,
  language,
  yamlMode,
  initialValue = '',
  loadContent,
  readOnly = false,
  enableDiff = false,
  diffSources,
  diffModifiedLabel,
  confirmUnsaved = false,
  requireModifiedToSave = false,
  confirmText,
  cancelText,
  saveFailedTitle,
  onSave,
  onClose,
  footerLeftExtra,
  footerRightExtra,
  bodyWrapper,
  bodyClassName,
  isDismissable,
  isKeyboardDismissDisabled
}) => {
  const { t } = useI18n()
  const [currData, setCurrData] = useState(initialValue)
  const [originalData, setOriginalData] = useState(initialValue)
  const [isLoading, setIsLoading] = useState(Boolean(loadContent))
  const [isDiff, setIsDiff] = useState(false)
  const [selectedDiffKey, setSelectedDiffKey] = useState(() => diffSources?.[0]?.key || '')
  const [sideBySide, setSideBySide] = useState(false)
  const [isConfirmOpen, setIsConfirmOpen] = useState(false)
  const [saving, setSaving] = useState(false)

  const isModified = currData !== originalData
  const loadContentRef = useRef(loadContent)
  loadContentRef.current = loadContent
  const hasLoader = Boolean(loadContent)

  useEffect(() => {
    const loader = loadContentRef.current
    if (!loader) {
      setCurrData(initialValue)
      setOriginalData(initialValue)
      return
    }

    let cancelled = false
    setIsLoading(true)
    void loader()
      .then((content) => {
        if (cancelled) return
        setCurrData(content)
        setOriginalData(content)
      })
      .catch((error) => {
        if (!cancelled) {
          notifyError(error)
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [hasLoader, initialValue])

  const handleClose = (): void => {
    if (!readOnly && confirmUnsaved && isModified) {
      setIsConfirmOpen(true)
      return
    }
    onClose()
  }

  const handleSave = async (): Promise<void> => {
    if (!onSave) return
    setSaving(true)
    try {
      const result = await onSave(currData)
      if (result === false) {
        setSaving(false)
        return
      }
      onClose()
    } catch (error) {
      notifyError(error, saveFailedTitle ? { title: saveFailedTitle } : undefined)
      setSaving(false)
    }
  }

  const activeDiffSource = diffSources?.find((item) => item.key === selectedDiffKey) ?? diffSources?.[0]
  const resolvedOriginalValue = enableDiff && isDiff ? (activeDiffSource?.value ?? originalData) : undefined

  const editorNode = isLoading ? (
    <div className="flex flex-col items-center justify-center h-full gap-4">
      <Spinner size="lg" />
      <p className="text-foreground/75">{t('resources.loading')}</p>
    </div>
  ) : (
    <BaseEditor
      language={language}
      yamlMode={yamlMode}
      value={currData}
      originalValue={resolvedOriginalValue}
      diffOriginalLabel={activeDiffSource?.originalLabel}
      diffModifiedLabel={diffModifiedLabel}
      readOnly={readOnly}
      compactPadding={readOnly}
      onChange={readOnly ? undefined : (value) => setCurrData(value)}
      diffRenderSideBySide={sideBySide}
    />
  )

  const resolvedFooterRightExtra =
    typeof footerRightExtra === 'function'
      ? footerRightExtra({ value: currData, isLoading })
      : footerRightExtra

  return (
    <BaseModal
      size="5xl"
      maxWidthPx={1400}
      isDismissable={isDismissable}
      isKeyboardDismissDisabled={isKeyboardDismissDisabled}
      contentClassName="flex h-[calc(100vh-4rem)] flex-col overflow-hidden"
      onClose={handleClose}
    >
      {isConfirmOpen && (
        <ConfirmModal
          title={t('override.cancelTitle')}
          description={t('override.unsavedDescription')}
          confirmText={t('override.discardChanges')}
          cancelText={t('override.continueEditing')}
          onChange={setIsConfirmOpen}
          onConfirm={onClose}
        />
      )}
      <BaseModalHeader
        title={
          <div className="flex flex-wrap items-center gap-2">
            <span>{title}</span>
            {headerExtra}
          </div>
        }
        subtitle={subtitle}
        onClose={handleClose}
        className="pb-2"
      />
      <ModalBody className={['flex-1 min-h-0 overflow-hidden', bodyClassName].filter(Boolean).join(' ')}>
        {bodyWrapper ? bodyWrapper(editorNode, currData, isLoading) : editorNode}
      </ModalBody>
      <ModalFooter className="px-6 pt-2 pb-3 flex items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3">
          {enableDiff && (
            <>
              <AppSwitch size="sm" isSelected={isDiff} onValueChange={setIsDiff}>
                {diffSources ? t('configViewer.diffToggle') : t('override.showChanges')}
              </AppSwitch>
              <AppSwitch
                size="sm"
                isSelected={sideBySide}
                isDisabled={!isDiff}
                onValueChange={setSideBySide}
              >
                {t('override.sideBySide')}
              </AppSwitch>
              {diffSources && diffSources.length > 0 && (
                <div className="flex items-center gap-2">
                  <span className="text-sm text-foreground/75">{t('configViewer.diffSource')}</span>
                  <Tabs
                    size="sm"
                    classNames={MODAL_SECTION_TABS_CLASSNAMES}
                    selectedKey={activeDiffSource?.key || diffSources[0].key}
                    isDisabled={!isDiff}
                    onSelectionChange={(key) => setSelectedDiffKey(String(key))}
                  >
                    {diffSources.map((source) => (
                      <Tab key={source.key} title={source.label} />
                    ))}
                  </Tabs>
                </div>
              )}
            </>
          )}
          {footerLeftExtra}
        </div>
        <div className="flex items-center gap-2">
          {resolvedFooterRightExtra}
          <Button
            size="sm"
            variant="flat"
            radius="lg"
            onPress={handleClose}
            className="h-8 px-4 font-medium text-foreground/80"
          >
            {cancelText ?? (readOnly ? t('common.close') : t('common.cancel'))}
          </Button>
          {!readOnly && onSave && (
            <Button
              size="sm"
              color="primary"
              radius="lg"
              isLoading={saving}
              isDisabled={(requireModifiedToSave && !isModified) || saving || isLoading}
              onPress={() => void handleSave()}
              className="h-8 px-5 font-medium shadow-sm"
            >
              {confirmText ?? t('common.save')}
            </Button>
          )}
        </div>
      </ModalFooter>
    </BaseModal>
  )
}

export default BaseEditorModal
