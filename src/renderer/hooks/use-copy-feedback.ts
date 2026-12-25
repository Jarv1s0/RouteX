import { useCallback, useEffect, useRef, useState } from 'react'
import { copyToClipboard } from '@renderer/utils/clipboard'
import { notifyError } from '@renderer/utils/notify'

interface UseCopyFeedbackOptions<T> {
  /** 复制成功反馈持续时间（毫秒），默认 1500ms */
  timeoutMs?: number
  /** 自定义复制成功回调 */
  onSuccess?: (key: T) => void
  /** 自定义失败处理；传入 null 可静默处理，未传入时默认调用 notifyError */
  onError?: ((error: unknown) => void) | null
}

/**
 * 统一管理剪贴板写入、已复制反馈态切换、超时自动复位及卸载定时器清理。
 */
export function useCopyFeedback<T = string>(options: UseCopyFeedbackOptions<T> = {}) {
  const { timeoutMs = 1500, onSuccess, onError } = options
  const [copiedKey, setCopiedKey] = useState<T | null>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const onSuccessRef = useRef(onSuccess)
  const onErrorRef = useRef(onError)

  onSuccessRef.current = onSuccess
  onErrorRef.current = onError

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }, [])

  const reset = useCallback(() => {
    clearTimer()
    setCopiedKey(null)
  }, [clearTimer])

  useEffect(() => clearTimer, [clearTimer])

  const copy = useCallback(
    async (text: string, key: T = 'default' as T): Promise<boolean> => {
      try {
        await copyToClipboard(text)
        setCopiedKey(key)
        onSuccessRef.current?.(key)
        clearTimer()
        timerRef.current = setTimeout(() => {
          timerRef.current = null
          setCopiedKey((current) => (current === key ? null : current))
        }, timeoutMs)
        return true
      } catch (error) {
        if (onErrorRef.current === null) {
          return false
        }
        if (onErrorRef.current) {
          onErrorRef.current(error)
        } else {
          notifyError(error)
        }
        return false
      }
    },
    [clearTimer, timeoutMs]
  )

  const isCopied = useCallback(
    (key: T = 'default' as T): boolean => copiedKey === key,
    [copiedKey]
  )

  return {
    copiedKey,
    isCopied,
    copy,
    reset
  }
}
