// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { notifyError, notifyInfo, notifySuccess } from './notify'

const mocks = vi.hoisted(() => ({
  toastError: vi.fn(),
  toastInfo: vi.fn(),
  toastSuccess: vi.fn()
}))

vi.mock('sonner', () => ({
  toast: {
    error: mocks.toastError,
    info: mocks.toastInfo,
    success: mocks.toastSuccess
  }
}))

vi.mock('@renderer/i18n', () => ({
  translate: (key: string) => key
}))

describe('notify', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('sends short error and info notifications to sonner with optional description', () => {
    notifyError(new Error('bad request'))
    expect(mocks.toastError).toHaveBeenCalledWith('bad request')

    notifyError('permission denied', {
      title: 'tun.startFailed',
      description: 'tun.permissionDenied'
    })
    expect(mocks.toastError).toHaveBeenCalledWith('tun.startFailed', {
      description: 'tun.permissionDenied'
    })

    notifyInfo('notice body', { title: 'Notice', description: 'extra detail' })
    expect(mocks.toastInfo).toHaveBeenCalledWith('Notice', {
      description: 'extra detail'
    })

    notifySuccess('done', { description: 'saved cleanly' })
    expect(mocks.toastSuccess).toHaveBeenCalledWith('done', {
      description: 'saved cleanly'
    })
  })

  it('preserves title as toast heading when description is omitted for short messages', () => {
    notifyError(new Error('timeout'), { title: 'Proxy 更新失败' })
    expect(mocks.toastError).toHaveBeenCalledWith('Proxy 更新失败', {
      description: 'timeout'
    })

    notifyError('Proxy 更新失败', { title: 'Proxy 更新失败' })
    expect(mocks.toastError).toHaveBeenCalledWith('Proxy 更新失败')

    notifyInfo('', { title: 'Notice Only' })
    expect(mocks.toastInfo).toHaveBeenCalledWith('Notice Only')
  })

  it('routes multiline or long messages to the global dialog event', () => {
    const listener = vi.fn()
    window.addEventListener('show-global-dialog', listener)

    notifyError('line 1\nline 2', { title: 'Failure Title' })

    expect(listener).toHaveBeenCalledTimes(1)
    const event = listener.mock.calls[0][0] as CustomEvent<{
      type: string
      title: string
      content: string
    }>
    expect(event.detail).toEqual({
      type: 'error',
      title: 'Failure Title',
      content: 'line 1\nline 2'
    })
    expect(mocks.toastError).not.toHaveBeenCalled()

    window.removeEventListener('show-global-dialog', listener)
  })
})
