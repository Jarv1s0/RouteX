// @vitest-environment jsdom
import React from 'react'
import { createPortal } from 'react-dom'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { handleKeyboardActivate } from './keyboard'

afterEach(cleanup)

describe('handleKeyboardActivate', () => {
  it.each(['Enter', ' '])('activates a focused card with %j', (key) => {
    const navigate = vi.fn()
    render(
      <div
        role="button"
        tabIndex={0}
        onKeyDown={(event) => handleKeyboardActivate(event, navigate)}
      >
        Open profiles
      </div>
    )

    expect(fireEvent.keyDown(screen.getByRole('button'), { key })).toBe(false)
    expect(navigate).toHaveBeenCalledTimes(1)
  })

  it.each(['Enter', ' '])('preserves child button keyboard behavior for %j', (key) => {
    const navigate = vi.fn()
    render(
      <div
        role="button"
        aria-label="Profile card"
        tabIndex={0}
        onKeyDown={(event) => handleKeyboardActivate(event, navigate)}
      >
        <button type="button">Update profile</button>
      </div>
    )

    expect(fireEvent.keyDown(screen.getByRole('button', { name: 'Update profile' }), { key })).toBe(
      true
    )
    expect(navigate).not.toHaveBeenCalled()
  })

  it.each(['Enter', ' '])('does not navigate from a portaled dialog control with %j', (key) => {
    const navigate = vi.fn()
    const { container } = render(
      <div
        role="button"
        tabIndex={0}
        onKeyDown={(event) => handleKeyboardActivate(event, navigate)}
      >
        Open profiles
        {createPortal(
          <div role="dialog" aria-label="Runtime configuration">
            <input type="checkbox" role="switch" aria-label="Compare configuration" />
          </div>,
          document.body
        )}
      </div>
    )
    const control = screen.getByRole('switch', { name: 'Compare configuration' })
    expect(container.contains(control)).toBe(false)

    expect(fireEvent.keyDown(control, { key })).toBe(true)
    expect(navigate).not.toHaveBeenCalled()
  })

  it('leaves other card keys unchanged', () => {
    const navigate = vi.fn()
    render(
      <div
        role="button"
        tabIndex={0}
        onKeyDown={(event) => handleKeyboardActivate(event, navigate)}
      >
        Open profiles
      </div>
    )

    expect(fireEvent.keyDown(screen.getByRole('button'), { key: 'Tab' })).toBe(true)
    expect(navigate).not.toHaveBeenCalled()
  })
})
