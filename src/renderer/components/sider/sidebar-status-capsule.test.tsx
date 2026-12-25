// @vitest-environment jsdom
import React from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Globe } from 'lucide-react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import SidebarStatusCapsule from './sidebar-status-capsule'

afterEach(cleanup)

describe('SidebarStatusCapsule', () => {
  it('supports keyboard activation on capsule without triggering navigation from trailing switch', () => {
    const onNavigate = vi.fn()
    const onPreload = vi.fn()
    const onValueChange = vi.fn()

    render(
      <SidebarStatusCapsule
        icon={Globe}
        label="Sysproxy"
        isSelected={false}
        onNavigate={onNavigate}
        onPreload={onPreload}
        onValueChange={onValueChange}
      />
    )

    const capsule = screen.getByRole('button', { name: 'Sysproxy' })
    fireEvent.mouseEnter(capsule)
    expect(onPreload).toHaveBeenCalledTimes(1)

    fireEvent.keyDown(capsule, { key: 'Enter' })
    fireEvent.keyDown(capsule, { key: ' ' })
    expect(onNavigate).toHaveBeenCalledTimes(2)

    const switchControl = screen.getByRole('switch', { name: 'Sysproxy' })
    expect(switchControl.getAttribute('aria-checked')).toBe('false')
    fireEvent.click(switchControl)
    expect(onValueChange).toHaveBeenCalledTimes(1)
    expect(onValueChange).toHaveBeenCalledWith(true)
    expect(onNavigate).toHaveBeenCalledTimes(2)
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
        onNavigate={vi.fn()}
        onPreload={vi.fn()}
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
        onNavigate={vi.fn()}
        onPreload={vi.fn()}
        onValueChange={onValueChange}
      />
    )

    fireEvent.click(screen.getByRole('switch', { name: 'TUN' }))
    expect(onValueChange).toHaveBeenCalledTimes(1)
  })
})
