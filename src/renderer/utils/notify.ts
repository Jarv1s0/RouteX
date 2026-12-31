import { toast } from 'sonner'
import { translate } from '@renderer/i18n'

type DialogType = 'info' | 'error' | 'warning' | 'success'

interface NotifyOptions {
  title?: string
  description?: string
}

function normalizeMessage(value: unknown): string {
  if (value instanceof Error) {
    return value.message || String(value)
  }
  if (typeof value === 'string') {
    return value
  }
  if (value && typeof value === 'object') {
    if ('invokeError' in value && typeof value.invokeError === 'string') {
      return value.invokeError
    }
    if ('message' in value && typeof value.message === 'string') {
      return value.message
    }
    try {
      return JSON.stringify(value, null, 2)
    } catch {
      return String(value)
    }
  }
  return String(value)
}

function showGlobalDialog(type: DialogType, title: string, content: string): void {
  window.dispatchEvent(
    new CustomEvent('show-global-dialog', {
      detail: { type, title, content }
    })
  )
}

function shouldUseDialog(message: string): boolean {
  return message.length > 120 || message.includes('\n')
}

function dispatchNotification(
  type: 'error' | 'info',
  value: unknown,
  options?: NotifyOptions
): void {
  const message = normalizeMessage(value)
  const title =
    options?.title ||
    translate(type === 'error' ? 'common.operationFailed' : 'common.notice')
  const description = options?.description

  if (shouldUseDialog(message) || (description ? shouldUseDialog(description) : false)) {
    const fullContent =
      description && description !== message ? `${message}\n\n${description}` : message
    showGlobalDialog(type, title, fullContent)
    return
  }

  const notifyFn = type === 'error' ? toast.error : toast.info
  if (description) {
    notifyFn(title, { description })
    return
  }

  if (options?.title) {
    if (message && message !== options.title) {
      notifyFn(options.title, { description: message })
      return
    }
    notifyFn(options.title)
    return
  }

  notifyFn(message)
}

export function notifyError(error: unknown, options?: NotifyOptions): void {
  dispatchNotification('error', error, options)
}

export function notifyInfo(message: unknown, options?: NotifyOptions): void {
  dispatchNotification('info', message, options)
}

export function notifySuccess(message: unknown, options?: Pick<NotifyOptions, 'description'>): void {
  const normalized = normalizeMessage(message)
  if (options?.description) {
    toast.success(normalized, { description: options.description })
    return
  }

  toast.success(normalized)
}

export function formatErrorMessage(error: unknown): string {
  return normalizeMessage(error)
}
