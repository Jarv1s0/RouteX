// @vitest-environment jsdom
import React from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ByPassEditorModal from './bypass-editor-modal'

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

vi.mock('@renderer/components/base/base-editor-modal', () => ({
  default: ({
    initialValue,
    onSave
  }: {
    initialValue: string
    onSave: (value: string) => boolean
  }) => {
    const [val, setVal] = React.useState(initialValue)
    return (
      <div>
        <textarea aria-label="yaml-editor" value={val} onChange={(e) => setVal(e.target.value)} />
        <button type="button" onClick={() => onSave(mocks.editorValue || val)}>
          save
        </button>
      </div>
    )
  }
}))

describe('ByPassEditorModal', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.editorValue = ''
  })

  afterEach(cleanup)

  it('serializes and parses bypass YAML using yaml package and rejects malformed content', () => {
    const onConfirm = vi.fn()
    render(
      <ByPassEditorModal
        bypass={['localhost', '127.0.0.1']}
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
})
