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
  expect([...timestamp.parentElement!.children].map((item) => item.textContent)).toEqual([
    '15:49:01',
    'INFO',
    'TCP'
  ])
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

  const timestamp = screen.getByText(log.time)
  expect(timestamp.title).toBe(log.time)
  expect([...timestamp.parentElement!.children].map((item) => item.textContent)).toEqual([
    log.time,
    'INFO',
    'TCP'
  ])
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

it('keeps time before the level when there is no protocol tag', () => {
  render(
    <HeroUIProvider>
      <LogItem {...log} payload="Configuration loaded" index={0} compact />
    </HeroUIProvider>
  )

  const timestamp = screen.getByText('15:49:01')
  expect([...timestamp.parentElement!.children].map((item) => item.textContent)).toEqual([
    '15:49:01',
    'INFO'
  ])
})

it('renders borderless tinted pills for level and protocol badges in compact view', () => {
  const { rerender } = render(
    <HeroUIProvider>
      <LogItem {...log} index={0} compact />
    </HeroUIProvider>
  )

  const infoBadge = screen.getByText('INFO')
  const tcpBadge = screen.getByText('TCP')
  expect(infoBadge.className).not.toContain('border')
  expect(infoBadge.className).toContain('bg-primary/10')
  expect(tcpBadge.className).not.toContain('border')
  expect(tcpBadge.className).toContain('bg-sky-500/10')

  rerender(
    <HeroUIProvider>
      <LogItem {...log} type="error" index={0} compact />
    </HeroUIProvider>
  )

  const errorBadge = screen.getByText('ERROR')
  expect(errorBadge.className).not.toContain('border')
  expect(errorBadge.className).toContain('bg-danger/10')
})
