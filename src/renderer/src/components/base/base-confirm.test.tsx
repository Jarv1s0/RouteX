// @vitest-environment jsdom
import React from 'react'
import { HeroUIProvider } from '@heroui/react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ConfirmModal from './base-confirm'

vi.mock('@renderer/i18n', () => ({
  useI18n: () => ({ t: (key: string) => key })
}))
vi.mock('@renderer/hooks/use-main-pane-modal-style', () => ({
  useMainPaneModalContentStyle: () => ({})
}))

afterEach(cleanup)

describe('ConfirmModal', () => {
  it('defaults confirm button to primary color and invokes callbacks', async () => {
    const onChange = vi.fn()
    const onConfirm = vi.fn().mockResolvedValue(undefined)

    render(
      <HeroUIProvider>
        <ConfirmModal title="Confirm Action" onChange={onChange} onConfirm={onConfirm} />
      </HeroUIProvider>
    )

    const confirmButton = screen.getByRole('button', { name: 'common.confirm' })
    expect(confirmButton.className).toContain('bg-primary')
    expect(confirmButton.className).not.toContain('bg-danger')

    fireEvent.click(confirmButton)
    await waitFor(() => {
      expect(onConfirm).toHaveBeenCalledTimes(1)
      expect(onChange).toHaveBeenCalledWith(false)
    })
  })

  it('uses danger styling when confirmColor="danger" is passed', () => {
    render(
      <HeroUIProvider>
        <ConfirmModal
          title="Delete Item"
          confirmColor="danger"
          onChange={vi.fn()}
          onConfirm={vi.fn()}
        />
      </HeroUIProvider>
    )

    const confirmButton = screen.getByRole('button', { name: 'common.confirm' })
    expect(confirmButton.className).toContain('bg-danger')
  })
})
