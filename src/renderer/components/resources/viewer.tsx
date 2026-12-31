import { Button } from '@heroui/react'
import React, { useCallback, useState } from 'react'
import * as yaml from 'yaml'
import { CircleCheck, Copy } from 'lucide-react'
import BaseEditorModal from '@renderer/components/base/base-editor-modal'
import type { Language } from '@renderer/components/base/base-editor.shared'
import { CustomContextMenu, ContextMenuItem } from '@renderer/components/ui/custom-context-menu'
import { useCopyFeedback } from '@renderer/hooks/use-copy-feedback'
import { useI18n } from '@renderer/i18n'
import { convertMrsRuleset, getFileStr, setFileStr } from '@renderer/api/file'
import { formatErrorMessage } from '@renderer/utils/notify'

type ResourceYamlEntry = {
  payload?: unknown
}

interface Props {
  onClose: () => void
  path: string
  type: string
  title: string
  providerType: string
  format?: string
  behavior?: string
}

const Viewer: React.FC<Props> = ({
  type,
  path,
  title,
  format,
  providerType,
  behavior,
  onClose
}) => {
  const { t } = useI18n()
  const { isCopied: checkCopied, copy } = useCopyFeedback({ timeoutMs: 1200 })
  const isCopied = checkCopied()
  const [contextMenuOpen, setContextMenuOpen] = useState(false)
  const [selectedText, setSelectedText] = useState('')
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

      if (type === 'Inline') {
        let parsedYaml: unknown
        try {
          parsedYaml = yaml.parse(fileContent)
        } catch {
          parsedYaml = null
        }
        if (parsedYaml && typeof parsedYaml === 'object') {
          const yamlObj = parsedYaml as Record<string, unknown>
          const providerMap = yamlObj[providerType]
          const targetObj =
            providerMap && typeof providerMap === 'object'
              ? (providerMap as Record<string, ResourceYamlEntry>)[title]
              : undefined
          const payload = targetObj?.payload
          if (payload) {
            const payloadKey = providerType === 'proxy-providers' ? 'proxies' : 'rules'
            return yaml.stringify({ [payloadKey]: payload })
          }
          if (targetObj) {
            return yaml.stringify(targetObj)
          }
        }
      }
      return fileContent
    } catch (error) {
      return `${t('common.operationFailed')}: ${formatErrorMessage(error)}`
    }
  }, [behavior, format, path, providerType, t, title, type])

  const copyText = useCallback(
    async (text: string) => {
      if (!text) return
      await copy(text)
    },
    [copy]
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
