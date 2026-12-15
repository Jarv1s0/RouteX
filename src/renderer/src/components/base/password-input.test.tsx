// @vitest-environment jsdom
import React from 'react'
import { HeroUIProvider } from '@heroui/react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import PasswordInput from './password-input'

vi.mock('@renderer/i18n', () => ({
  useI18n: () => ({ t: (key: string) => key })
}))

afterEach(cleanup)

describe('PasswordInput', () => {
  it('toggles input visibility with default i18n labels and prevents blur on mousedown', () => {
    render(
      <HeroUIProvider>
        <PasswordInput aria-label="Password" value="secret" onValueChange={vi.fn()} />
      </HeroUIProvider>
    )

    const input = screen.getByLabelText('Password') as HTMLInputElement
    expect(input.type).toBe('password')

    const toggleButton = screen.getByRole('button', { name: 'settings.webdav.showPassword' })
    const mouseDownEvent = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
    toggleButton.dispatchEvent(mouseDownEvent)
    expect(mouseDownEvent.defaultPrevented).toBe(true)

    fireEvent.click(toggleButton)
    expect(input.type).toBe('text')
    expect(screen.getByRole('button', { name: 'settings.webdav.hidePassword' })).toBeTruthy()
  })

  it('uses custom showLabel and hideLabel when provided', () => {
    render(
      <HeroUIProvider>
        <PasswordInput
          aria-label="Token"
          showLabel="Show token"
          hideLabel="Hide token"
          value="ghp_123"
          onValueChange={vi.fn()}
        />
      </HeroUIProvider>
    )

    const toggleButton = screen.getByRole('button', { name: 'Show token' })
    fireEvent.click(toggleButton)
    expect(screen.getByRole('button', { name: 'Hide token' })).toBeTruthy()
  })
})
