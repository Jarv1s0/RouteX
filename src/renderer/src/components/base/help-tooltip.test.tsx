// @vitest-environment jsdom
import React from 'react'
import { HeroUIProvider } from '@heroui/react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import HelpTooltip from './help-tooltip'

afterEach(cleanup)

describe('HelpTooltip', () => {
  it('uses string content as default aria-label and applies unified compact icon styles', () => {
    render(
      <HeroUIProvider>
        <HelpTooltip content="Enable lightweight mode after closing window" />
      </HeroUIProvider>
    )

    const button = screen.getByRole('button', {
      name: 'Enable lightweight mode after closing window'
    })
    expect(button.className).toContain('h-6')
    expect(button.className).toContain('w-6')
    expect(button.className).toContain('min-w-6')
    expect(button.className).toContain('text-foreground/65')

    const icon = button.querySelector('svg')
    expect(icon).toBeTruthy()
    expect(icon?.getAttribute('class')).toContain('text-base')
  })

  it('uses explicit ariaLabel when content is rich JSX', () => {
    render(
      <HeroUIProvider>
        <HelpTooltip
          placement="bottom"
          ariaLabel="Targets help"
          tooltipClassName="max-w-[260px]"
          content={
            <div>
              <p>Line 1</p>
              <p>Line 2</p>
            </div>
          }
        />
      </HeroUIProvider>
    )

    expect(screen.getByRole('button', { name: 'Targets help' })).toBeTruthy()
  })
})
