// @vitest-environment jsdom
import React from 'react'
import { HeroUIProvider } from '@heroui/react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ConnectionsToolbar from './connections-toolbar'
import { DEFAULT_CONNECTION_QUICK_FILTER } from './shared'
import { CARD_STYLES } from '@renderer/utils/card-styles'

vi.mock('@renderer/i18n', () => ({
  useI18n: () => ({ t: (key: string) => key })
}))

vi.stubGlobal(
  'ResizeObserver',
  class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
)

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('ConnectionsToolbar', () => {
  it('opens the sort dropdown top-aligned without clipping header items and triggers callbacks', async () => {
    const onOrderByChange = vi.fn().mockResolvedValue(undefined)
    const onDirectionToggle = vi.fn().mockResolvedValue(undefined)
    const setViewMode = vi.fn()

    render(
      <HeroUIProvider>
        <ConnectionsToolbar
          activeCount={9}
          closedCount={0}
          filteredCount={9}
          totalCount={9}
          tab="active"
          viewMode="list"
          filter=""
          quickFilter={DEFAULT_CONNECTION_QUICK_FILTER}
          quickFilterCounts={{
            route: { all: 9, proxy: 9, direct: 0 },
            network: { all: 9, tcp: 9, udp: 0 }
          }}
          connectionOrderBy="time"
          connectionDirection="asc"
          isPaused={false}
          showHidden={false}
          hiddenRulesCount={0}
          setFilter={vi.fn()}
          setQuickFilter={vi.fn()}
          setViewMode={setViewMode}
          setPaused={vi.fn()}
          setShowHidden={vi.fn()}
          onTabChange={vi.fn()}
          onOrderByChange={onOrderByChange}
          onDirectionToggle={onDirectionToggle}
          onBulkAction={vi.fn()}
          onClearAllHidden={vi.fn()}
        />
      </HeroUIProvider>
    )

    expect(CARD_STYLES.GLASS_POPOVER).toContain('justify-start')

    const sortTrigger = screen.getByRole('button', {
      name: 'connections.sort: connections.order.time'
    })
    await act(async () => {
      fireEvent.click(sortTrigger)
    })

    const uploadItem = await screen.findByText('connections.order.upload')
    const descItem = screen.getByText('connections.sortDesc')
    const contentEl = uploadItem.closest('[data-slot="content"]')

    expect(contentEl).not.toBeNull()
    expect(contentEl?.className).toContain('justify-start')
    expect(contentEl?.className).not.toContain('justify-center')
    expect(contentEl?.className).toContain('overflow-y-auto')
    expect(contentEl?.className).toContain('max-h-[min(460px,calc(100vh-128px))]')
    expect(contentEl?.className).not.toContain('max-h-[300px]')

    expect(screen.getByText('connections.sort')).toBeTruthy()
    expect(screen.getByText('connections.sortDirection')).toBeTruthy()
    expect(screen.getByText('connections.sortAsc')).toBeTruthy()
    expect(descItem).toBeTruthy()

    await act(async () => {
      fireEvent.click(uploadItem)
    })
    expect(onOrderByChange).toHaveBeenCalledWith('upload')

    await act(async () => {
      fireEvent.click(sortTrigger)
    })
    const nextDescItem = await screen.findByText('connections.sortDesc')
    await act(async () => {
      fireEvent.click(nextDescItem)
    })
    expect(onDirectionToggle).toHaveBeenCalledTimes(1)

    const viewTrigger = screen.getByRole('button', { name: 'connections.viewSwitch' })
    await act(async () => {
      fireEvent.click(viewTrigger)
    })
    const tableItem = await screen.findByText('connections.tableView')
    const viewContentEl = tableItem.closest('[data-slot="content"]')
    expect(viewContentEl?.className).toContain('justify-start')
    expect(viewContentEl?.className).not.toContain('justify-center')

    await act(async () => {
      fireEvent.click(tableItem)
    })
    expect(setViewMode).toHaveBeenCalledWith('table')
  })
})
