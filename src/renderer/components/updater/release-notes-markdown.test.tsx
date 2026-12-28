// @vitest-environment jsdom
import React from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ReleaseNotesMarkdown from './release-notes-markdown'
import { openExternalUrl } from '@renderer/api/app'

vi.mock('@heroui/react', () => ({
  Code: ({ children }: { children: React.ReactNode }) => <code>{children}</code>
}))

vi.mock('@renderer/api/app', () => ({
  openExternalUrl: vi.fn().mockResolvedValue(undefined)
}))

vi.mock('@renderer/utils/notify', () => ({
  notifyError: vi.fn()
}))

describe('ReleaseNotesMarkdown', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(cleanup)

  it('strips leading changelog heading and renders headings, lists, inline code, emphasis, and safe links', () => {
    const markdown = [
      '# 更新日志',
      '',
      '## v4.7.0',
      '',
      '### 新增',
      '- 支持 `GeoData` 按需下载与 **自动备份**',
      '- 查看 [GitHub](https://github.com/Jarv1s0/RouteX) 与 [危险链接](javascript:alert(1))',
      '',
      '1. 第一步 *验证*',
      '2. 第二步完成',
      '',
      '```bash',
      'pnpm verify',
      '```'
    ].join('\n')

    const { container } = render(<ReleaseNotesMarkdown>{markdown}</ReleaseNotesMarkdown>)

    expect(screen.queryByText('更新日志')).toBeNull()
    expect(screen.getByRole('heading', { level: 2, name: 'v4.7.0' })).toBeTruthy()
    expect(screen.getByRole('heading', { level: 3, name: '新增' })).toBeTruthy()
    expect(container.querySelector('code')?.textContent).toBe('GeoData')
    expect(container.querySelector('strong')?.textContent).toBe('自动备份')
    expect(container.querySelector('em')?.textContent).toBe('验证')
    expect(container.querySelector('pre code')?.textContent).toBe('pnpm verify')
    expect(container.querySelectorAll('ul li')).toHaveLength(2)
    expect(container.querySelectorAll('ol li')).toHaveLength(2)

    const link = screen.getByRole('link', { name: 'GitHub' })
    fireEvent.click(link)
    expect(openExternalUrl).toHaveBeenCalledWith('https://github.com/Jarv1s0/RouteX')

    // Unsafe protocols must not render as clickable links.
    expect(screen.queryByRole('link', { name: '危险链接' })).toBeNull()
    expect(screen.getByText(/危险链接/)).toBeTruthy()
  })
})
