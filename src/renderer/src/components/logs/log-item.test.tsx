// @vitest-environment jsdom
import React from 'react'
import { HeroUIProvider } from '@heroui/react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import LogItem from './log-item'

vi.mock('@renderer/i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))

afterEach(cleanup)

const log = {
  type: 'info' as const,
  payload: '[TCP] example.com using DIRECT',
  time: '2026/12/15 15:49:01',
  shortTime: '15:49:01.075'
}

it('shortens compact timestamps while preserving milliseconds in hover and detail data', () => {
  const onPress = vi.fn()
  render(
    <HeroUIProvider>
      <LogItem {...log} index={0} compact onPress={onPress} />
    </HeroUIProvider>
  )

  const timestamp = screen.getByText('15:49:01')
  expect(timestamp.title).toBe('2026/12/15 15:49:01 (15:49:01.075)')
  expect(screen.queryByText('15:49:01.075')).toBeNull()
  fireEvent.click(timestamp)
  expect(onPress).toHaveBeenCalledWith(log)
})

it('keeps the expanded view timestamp unchanged', () => {
  render(
    <HeroUIProvider>
      <LogItem {...log} index={0} compact={false} />
    </HeroUIProvider>
  )

  expect(screen.getByText(log.time).title).toBe(log.time)
})

it('shortens milliseconds from a full timestamp when shortTime is unavailable', () => {
  const fullTime = '2026/12/15 15:49:01.075'
  render(
    <HeroUIProvider>
      <LogItem {...log} time={fullTime} shortTime={undefined} index={0} compact />
    </HeroUIProvider>
  )

  expect(screen.getByText('15:49:01').title).toBe(fullTime)
})
