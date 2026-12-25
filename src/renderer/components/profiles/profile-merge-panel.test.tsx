// @vitest-environment jsdom
import type { ButtonHTMLAttributes, PropsWithChildren } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ProfileMergePanel from './profile-merge-panel'

const mocks = vi.hoisted(() => ({
  profileConfig: {
    current: 'primary-1',
    actives: ['primary-1', 'extra-1'],
    mergeTargets: { 'primary-1': [] as string[] },
    items: []
  } as ProfileConfig,
  report: {
    primaryId: 'primary-1',
    members: [
      {
        id: 'primary-1',
        name: 'liangxin',
        primary: true,
        nodes: ['HK-01'],
        providers: [],
        renamed: [],
        discarded: [],
        discardedProviders: []
      },
      {
        id: 'extra-1',
        name: '自建',
        primary: false,
        nodes: ['US-AnyTLS'],
        providers: [],
        renamed: [],
        discarded: [],
        discardedProviders: []
      }
    ],
    availableTargets: ['Proxy', 'YouTube'],
    missingTargets: [],
    targets: []
  } as ProfileMergeReport,
  mutateProfileConfig: vi.fn(),
  mutateReport: vi.fn(),
  setProfileMergeTargets: vi.fn().mockResolvedValue(undefined)
}))

vi.mock('swr', () => ({
  default: () => ({
    data: mocks.report,
    error: undefined,
    isValidating: false,
    mutate: mocks.mutateReport
  })
}))

vi.mock('@renderer/hooks/use-profile-config', () => ({
  useProfileConfig: () => ({
    profileConfig: mocks.profileConfig,
    mutateProfileConfig: mocks.mutateProfileConfig
  })
}))

vi.mock('@renderer/api/profile', () => ({
  getProfileMergeReport: vi.fn(),
  setProfileMergeTargets: (...args: unknown[]) => mocks.setProfileMergeTargets(...args)
}))

vi.mock('@renderer/utils/ipc-channels', () => ({
  ON: {
    profileConfigUpdated: 'profileConfigUpdated',
    overrideConfigUpdated: 'overrideConfigUpdated',
    controledMihomoConfigUpdated: 'controledMihomoConfigUpdated',
    appConfigUpdated: 'appConfigUpdated',
    quickRulesConfigUpdated: 'quickRulesConfigUpdated'
  },
  onIpc: () => () => {}
}))

vi.mock('@renderer/i18n', async () => {
  const { zhCN } = await import('@renderer/i18n/locales/zh-CN')
  return {
    useI18n: () => ({
      t: (key: keyof typeof zhCN, values: Record<string, string | number> = {}) =>
        zhCN[key].replace(/\{(\w+)\}/g, (_, name: string) => String(values[name]))
    })
  }
})

vi.mock('@heroui/react', () => ({
  Button: ({
    children,
    onPress,
    isDisabled
  }: PropsWithChildren<
    ButtonHTMLAttributes<HTMLButtonElement> & {
      onPress?: () => void
      isDisabled?: boolean
      isLoading?: boolean
    }
  >) => (
    <button type="button" onClick={onPress} disabled={isDisabled}>
      {children}
    </button>
  ),
  Spinner: () => <span />
}))

vi.mock('@renderer/components/base/help-tooltip', () => ({
  default: ({ ariaLabel }: { ariaLabel: string }) => <button type="button" aria-label={ariaLabel} />
}))

beforeEach(() => {
  mocks.profileConfig = {
    current: 'primary-1',
    actives: ['primary-1', 'extra-1'],
    mergeTargets: { 'primary-1': [] },
    items: []
  }
  mocks.report = {
    primaryId: 'primary-1',
    members: [
      {
        id: 'primary-1',
        name: 'liangxin',
        primary: true,
        nodes: ['HK-01'],
        providers: [],
        renamed: [],
        discarded: [],
        discardedProviders: []
      },
      {
        id: 'extra-1',
        name: '自建',
        primary: false,
        nodes: ['US-AnyTLS'],
        providers: [],
        renamed: [],
        discarded: [],
        discardedProviders: []
      }
    ],
    availableTargets: ['Proxy', 'YouTube'],
    missingTargets: [],
    targets: []
  }
  mocks.setProfileMergeTargets.mockClear()
})

afterEach(() => {
  cleanup()
})

describe('ProfileMergePanel', () => {
  it('collapses target groups by default, keeps help visible, and persists selections after expanding', async () => {
    render(<ProfileMergePanel />)

    expect(screen.getByText('由配置 / 覆写管理')).toBeTruthy()
    expect(screen.getByRole('button', { name: '接入策略组说明' })).toBeTruthy()
    const toggle = screen.getByRole('button', { name: '接入策略组' })
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByRole('button', { name: '保存并应用' })).toBeNull()

    fireEvent.click(toggle)
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getAllByText('接入策略组')).toHaveLength(1)

    fireEvent.click(screen.getByRole('button', { name: 'Proxy' }))
    fireEvent.click(screen.getByRole('button', { name: '保存并应用' }))

    await waitFor(() => {
      expect(mocks.setProfileMergeTargets).toHaveBeenCalledWith('primary-1', ['Proxy'])
    })
  })

  it('starts expanded when targets are already saved and can still be collapsed manually', () => {
    mocks.profileConfig.mergeTargets = { 'primary-1': ['Proxy'] }
    mocks.report.targets = [
      { name: 'Proxy', addedNodes: 1, addedProviders: 0, skippedNodes: [], skippedProviders: [] }
    ]

    render(<ProfileMergePanel />)

    const toggle = screen.getByRole('button', { name: '接入策略组' })
    expect(toggle.getAttribute('aria-expanded')).toBe('true')

    fireEvent.click(toggle)
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByRole('button', { name: '保存并应用' })).toBeNull()
  })
})
