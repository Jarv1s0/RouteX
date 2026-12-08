// @vitest-environment jsdom
import React, { useState } from 'react'
import { HeroUIProvider } from '@heroui/react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import ToolbarFilterInput from './toolbar-filter-input'

vi.mock('@renderer/i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))

afterEach(cleanup)

function Harness() {
  const [value, setValue] = useState('')
  const [status, setStatus] = useState<'all' | 'enabled' | 'disabled'>('all')

  return (
    <HeroUIProvider>
      <ToolbarFilterInput
        value={value}
        onValueChange={setValue}
        placeholder="Filter..."
        countLabel={status === 'all' ? '2 / 2' : '1 / 2'}
        activeChips={
          status === 'all'
            ? []
            : [
                {
                  key: 'status',
                  label: status,
                  onRemove: () => setStatus('all')
                }
              ]
        }
        filterGroups={[
          {
            key: 'status',
            title: 'Status',
            options: [
              {
                key: 'all',
                label: 'All',
                count: 2,
                active: status === 'all',
                onSelect: () => setStatus('all')
              },
              {
                key: 'enabled',
                label: 'Enabled',
                count: 1,
                active: status === 'enabled',
                onSelect: () => setStatus('enabled')
              },
              {
                key: 'disabled',
                label: 'Disabled',
                count: 1,
                active: status === 'disabled',
                onSelect: () => setStatus('disabled')
              }
            ]
          }
        ]}
        onResetFilters={() => setStatus('all')}
      />
    </HeroUIProvider>
  )
}

it('renders inline count, applies popover filters, removes chips, and clears search text', () => {
  render(<Harness />)

  expect(screen.getByText('2 / 2')).toBeTruthy()
  const input = screen.getByPlaceholderText('Filter...') as HTMLInputElement
  fireEvent.change(input, { target: { value: 'github' } })
  expect(input.value).toBe('github')

  fireEvent.click(screen.getByRole('button', { name: 'common.clearSearch' }))
  expect(input.value).toBe('')

  fireEvent.click(screen.getByRole('button', { name: 'common.quickFilters' }))
  fireEvent.click(screen.getByRole('button', { name: /Disabled/ }))
  expect(screen.getByText('1 / 2')).toBeTruthy()

  fireEvent.click(screen.getByRole('button', { name: 'common.close disabled' }))
  expect(screen.getByText('2 / 2')).toBeTruthy()
})
