import { Button } from '@heroui/react'
import React, { useCallback, useEffect, useRef, useState } from 'react'
import * as yaml from 'js-yaml'
import { CircleCheck, Copy } from 'lucide-react'
import BaseEditorModal from '@renderer/components/base/base-editor-modal'
import type { Language } from '@renderer/components/base/base-editor.shared'
import { CustomContextMenu, ContextMenuItem } from '@renderer/components/ui/custom-context-menu'
import { useI18n } from '@renderer/i18n'
import { convertMrsRuleset, getFileStr, setFileStr } from '@renderer/api/file'
import { formatErrorMessage, notifyError } from '@renderer/utils/notify'

type ResourceYamlEntry = {
  payload?: unknown
}

interface Props {
  onClose: () => void
  path: string
  type: string
  title: string
  privderType: string
  format?: string
  behavior?: string
}

const Viewer: React.FC<Props> = ({
  type,
  path,
  title,
  format,
  privderType,
  behavior,
  onClose
}) => {
  const { t } = useI18n()
  const [isCopied, setIsCopied] = useState(false)
  const [contextMenuOpen, setContextMenuOpen] = useState(false)
  const [selectedText, setSelectedText] = useState('')
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [language, setLanguage] = useState<Language>(
    !format || format === 'YamlRule' ? 'yaml' : 'text'
  )

  const loadContent = useCallback(async (): Promise<string> => {
    try {
      let fileContent: string
      if (format === 'MrsRule' || format === 'mrs') {
        fileContent = await convertMrsRuleset(path, behavior || 'domain')
        setLanguage('text')
      } else if (type === 'Inline') {
        fileContent = await getFileStr('config.yaml')
        setLanguage('yaml')
      } else {
        fileContent = await getFileStr(path)
        setLanguage(!format || format === 'YamlRule' ? 'yaml' : 'text')
      }

      let parsedYaml: unknown
      try {
        parsedYaml = yaml.load(fileContent)
      } catch {
        parsedYaml = null
      }
      if (parsedYaml && typeof parsedYaml === 'object') {
        const yamlObj = parsedYaml as Record<string, unknown>
        const providerMap = yamlObj[privderType]
        const targetObj =
          providerMap && typeof providerMap === 'object'
            ? (providerMap as Record<string, ResourceYamlEntry>)[title]
            : undefined
        const payload = targetObj?.payload
        if (payload) {
          const payloadKey = privderType === 'proxy-providers' ? 'proxies' : 'rules'
          return yaml.dump({ [payloadKey]: payload })
        }
        if (targetObj) {
          return yaml.dump(targetObj)
        }
      }
      return fileContent
    } catch (error) {
      return `${t('common.operationFailed')}: ${formatErrorMessage(error)}`
    }
  }, [behavior, format, path, privderType, t, title, type])

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current) {
        clearTimeout(copiedTimerRef.current)
      }
    }
  }, [])

  const markCopied = useCallback(() => {
    if (copiedTimerRef.current) {
      clearTimeout(copiedTimerRef.current)
    }

    setIsCopied(true)
    copiedTimerRef.current = setTimeout(() => {
      setIsCopied(false)
      copiedTimerRef.current = null
    }, 1200)
  }, [])

  const copyText = useCallback(
    async (text: string) => {
      if (!text) return

      try {
        await navigator.clipboard.writeText(text)
        markCopied()
      } catch (error) {
        const textArea = document.createElement('textarea')
        try {
          textArea.value = text
          textArea.style.position = 'fixed'
          textArea.style.opacity = '0'
          document.body.appendChild(textArea)
          textArea.select()
          document.execCommand('copy')
          markCopied()
        } catch {
          notifyError(error)
        } finally {
          textArea.remove()
        }
      }
    },
    [markCopied]
  )

  const handleEditorContextMenu = useCallback(() => {
    setSelectedText(window.getSelection()?.toString() || '')
  }, [])

  return (
    <BaseEditorModal
      title={title}
      language={language}
      loadContent={loadContent}
      readOnly={type !== 'File'}
      cancelText={t('common.close')}
      confirmText={t('common.save')}
      isDismissable={!contextMenuOpen}
      isKeyboardDismissDisabled={contextMenuOpen}
      bodyClassName="!px-6 !pt-1 !pb-3"
      onSave={type === 'File' ? (value) => setFileStr(path, value) : undefined}
      onClose={onClose}
      bodyWrapper={(editor, currentValue, isLoading) => (
        <CustomContextMenu
          onOpenChange={setContextMenuOpen}
          items={
            <ContextMenuItem
              disabled={isLoading || !currentValue}
              onSelect={() => void copyText(selectedText || currentValue)}
            >
              <Copy />
              {t('common.copy')}
            </ContextMenuItem>
          }
        >
          <div className="h-full min-h-0" onContextMenuCapture={handleEditorContextMenu}>
            {editor}
          </div>
        </CustomContextMenu>
      )}
      footerRightExtra={({ value, isLoading }) => (
        <Button
          size="sm"
          variant="flat"
          radius="lg"
          isDisabled={isLoading || !value}
          color={isCopied ? 'success' : 'default'}
          startContent={isCopied ? <CircleCheck className="text-base" /> : <Copy className="text-base" />}
          onPress={() => void copyText(value)}
          className="h-8 px-4 font-medium"
        >
          {isCopied ? t('common.copied') : t('common.copy')}
        </Button>
      )}
    />
  )
}

export default Viewer
