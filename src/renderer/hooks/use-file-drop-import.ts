import { useEffect, useRef, useState } from 'react'
import { desktop } from '@renderer/api/desktop'
import { readTextFile } from '@renderer/api/file'

interface UseFileDropImportOptions {
  extensions: readonly string[]
  onImportFile: (file: File, filePath: string, content: string) => Promise<void>
  onError: (error: unknown) => void
  onUnsupportedFile: () => void
}

/**
 * 为列表容器提供本地配置文件拖放解析与导入状态管理。
 */
export function useFileDropImport<T extends HTMLElement = HTMLDivElement>({
  extensions,
  onImportFile,
  onError,
  onUnsupportedFile
}: UseFileDropImportOptions): {
  containerRef: React.RefObject<T | null>
  fileOver: boolean
} {
  const containerRef = useRef<T | null>(null)
  const [fileOver, setFileOver] = useState(false)
  const isProcessingDropRef = useRef(false)
  const latestRef = useRef({ extensions, onImportFile, onError, onUnsupportedFile })

  useEffect(() => {
    latestRef.current = { extensions, onImportFile, onError, onUnsupportedFile }
  }, [extensions, onError, onImportFile, onUnsupportedFile])

  useEffect(() => {
    const element = containerRef.current
    if (!element) return

    const handleDragOver = (e: DragEvent): void => {
      e.preventDefault()
      e.stopPropagation()
      setFileOver(true)
    }

    const handleDragLeave = (e: DragEvent): void => {
      e.preventDefault()
      e.stopPropagation()
      setFileOver(false)
    }

    const handleDrop = async (event: DragEvent): Promise<void> => {
      event.preventDefault()
      event.stopPropagation()
      if (isProcessingDropRef.current) return
      isProcessingDropRef.current = true
      try {
        const file = event.dataTransfer?.files?.[0]
        if (!file) return

        const lowerName = file.name.toLowerCase()
        const {
          extensions: allowedExts,
          onImportFile: handleFile,
          onError: handleError,
          onUnsupportedFile: handleUnsupported
        } = latestRef.current

        if (allowedExts.some((ext) => lowerName.endsWith(ext))) {
          try {
            const filePath = desktop.getPathForFile(file)
            const content = await readTextFile(filePath)
            await handleFile(file, filePath, content)
          } catch (error) {
            handleError(error)
          }
        } else {
          handleUnsupported()
        }
      } finally {
        isProcessingDropRef.current = false
        setFileOver(false)
      }
    }

    element.addEventListener('dragover', handleDragOver)
    element.addEventListener('dragleave', handleDragLeave)
    element.addEventListener('drop', handleDrop)

    return (): void => {
      element.removeEventListener('dragover', handleDragOver)
      element.removeEventListener('dragleave', handleDragLeave)
      element.removeEventListener('drop', handleDrop)
    }
  }, [])

  return { containerRef, fileOver }
}
