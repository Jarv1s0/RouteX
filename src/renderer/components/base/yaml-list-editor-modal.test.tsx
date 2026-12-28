// @vitest-environment jsdom
import React from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import YamlListEditorModal from './yaml-list-editor-modal'

const mocks = vi.hoisted(() => ({
  notifyError: vi.fn(),
  editorValue: ''
}))

vi.mock('@renderer/i18n', () => ({
  useI18n: () => ({ t: (key: string) => key })
}))

vi.mock('@renderer/utils/notify', () => ({
  notifyError: mocks.notifyError
}))

vi.mock('@renderer/components/base/base-editor-modal', () => {
  function MockBaseEditorModal({
    title,
    initialValue,
    onSave
  }: {
    title: string
    initialValue: string
    onSave: (value: string) => boolean
  }) {
    const [val, setVal] = React.useState(initialValue)
    return (
      <div>
        <h2>{title}</h2>
        <textarea aria-label="yaml-editor" value={val} onChange={(e) => setVal(e.target.value)} />
        <button type="button" onClick={() => onSave(mocks.editorValue || val)}>
          save
        </button>
      </div>
    )
  }

  return { default: MockBaseEditorModal }
})

describe('YamlListEditorModal', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.editorValue = ''
  })

  afterEach(cleanup)

  it('serializes and parses bypass YAML and rejects malformed content', () => {
    const onConfirm = vi.fn()
    render(
      <YamlListEditorModal
        title="sysproxy.editBypassYaml"
        rootKey="bypass"
        items={['localhost', '127.0.0.1']}
        onCancel={vi.fn()}
        onConfirm={onConfirm}
      />
    )

    const textarea = screen.getByLabelText('yaml-editor') as HTMLTextAreaElement
    expect(textarea.value).toContain('bypass:')
    expect(textarea.value).toContain('localhost')

    fireEvent.click(screen.getByRole('button', { name: 'save' }))
    expect(onConfirm).toHaveBeenCalledWith(['localhost', '127.0.0.1'])
    expect(mocks.notifyError).not.toHaveBeenCalled()

    mocks.editorValue = 'bypass: not-an-array'
    fireEvent.click(screen.getByRole('button', { name: 'save' }))
    expect(mocks.notifyError).toHaveBeenCalledWith('sysproxy.yamlFormatError')

    mocks.editorValue = 'bypass: ['
    fireEvent.click(screen.getByRole('button', { name: 'save' }))
    expect(mocks.notifyError).toHaveBeenCalledTimes(2)
  })

  it('supports TUN route-exclude-address lists, trimming, empty null lists, and rejects invalid items', () => {
    const onConfirm = vi.fn()
    render(
      <YamlListEditorModal
        title="tun.editRouteExcludeAddressYaml"
        rootKey="route-exclude-address"
        items={['192.168.0.0/16']}
        onCancel={vi.fn()}
        onConfirm={onConfirm}
      />
    )

    const textarea = screen.getByLabelText('yaml-editor') as HTMLTextAreaElement
    expect(textarea.value).toContain('route-exclude-address:')
    expect(textarea.value).toContain('192.168.0.0/16')

    mocks.editorValue = 'route-exclude-address:\n  - " 172.20.0.0/16 "\n  - fc00::/7\n'
    fireEvent.click(screen.getByRole('button', { name: 'save' }))
    expect(onConfirm).toHaveBeenLastCalledWith(['172.20.0.0/16', 'fc00::/7'])

    mocks.editorValue = 'route-exclude-address:\n'
    fireEvent.click(screen.getByRole('button', { name: 'save' }))
    expect(onConfirm).toHaveBeenLastCalledWith([])

    mocks.editorValue = 'route-exclude-address:\n  - 123\n'
    fireEvent.click(screen.getByRole('button', { name: 'save' }))
    expect(mocks.notifyError).toHaveBeenCalledWith('sysproxy.yamlFormatError')

    mocks.editorValue = 'route-exclude-address:\n  - "   "\n'
    fireEvent.click(screen.getByRole('button', { name: 'save' }))
    expect(mocks.notifyError).toHaveBeenCalledTimes(2)
  })
})
