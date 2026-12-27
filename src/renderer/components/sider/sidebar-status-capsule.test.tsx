// @vitest-environment jsdom
import React from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Globe } from 'lucide-react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import SidebarStatusCapsule from './sidebar-status-capsule'

afterEach(cleanup)

describe('SidebarStatusCapsule', () => {
  it('renders a single switch control that toggles on click', () => {
    const onValueChange = vi.fn()

    render(
      <SidebarStatusCapsule
        icon={Globe}
        label="Sysproxy"
        isSelected={false}
        onValueChange={onValueChange}
      />
    )

    const switchControl = screen.getByRole('switch', { name: 'Sysproxy' })
    expect(switchControl.getAttribute('aria-checked')).toBe('false')
    expect(screen.queryByRole('button', { name: 'Sysproxy' })).toBeNull()

    fireEvent.click(switchControl)
    expect(onValueChange).toHaveBeenCalledTimes(1)
    expect(onValueChange).toHaveBeenCalledWith(true)
  })

  it('prevents duplicate toggles while async change is pending and respects disabled state', async () => {
    let resolveToggle: (() => void) | undefined
    const onValueChange = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveToggle = resolve
        })
    )

    const { rerender } = render(
      <SidebarStatusCapsule
        icon={Globe}
        label="TUN"
        isSelected={true}
        onValueChange={onValueChange}
      />
    )

    const switchControl = screen.getByRole('switch', { name: 'TUN' })
    expect(switchControl.getAttribute('aria-checked')).toBe('true')

    fireEvent.click(switchControl)
    fireEvent.click(switchControl)
    expect(onValueChange).toHaveBeenCalledTimes(1)
    expect(onValueChange).toHaveBeenCalledWith(false)

    await act(async () => {
      resolveToggle?.()
    })

    rerender(
      <SidebarStatusCapsule
        icon={Globe}
        label="TUN"
        isSelected={false}
        isDisabled
        onValueChange={onValueChange}
      />
    )

    fireEvent.click(screen.getByRole('switch', { name: 'TUN' }))
    expect(onValueChange).toHaveBeenCalledTimes(1)
  })
})
