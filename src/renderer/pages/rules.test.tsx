// @vitest-environment jsdom
import React from 'react'
import { HeroUIProvider } from '@heroui/react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import RulesPage from './rules'

vi.stubGlobal(
  'ResizeObserver',
  class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
)

const mocks = vi.hoisted(() => ({
  rules: {
    rules: [
      { type: 'RuleSet', payload: 'shared-provider', proxy: 'FirstGroup' },
      { type: 'RuleSet', payload: 'shared-provider', proxy: 'SecondGroup' }
    ]
  },
  providers: {
    providers: {
      'shared-provider': { name: 'shared-provider', format: 'mrs', vehicleType: 'HTTP' },
      unused: { name: 'unused', format: 'yaml', vehicleType: 'File' }
    }
  },
  toggle: vi.fn().mockResolvedValue(undefined),
  updateRuleProvider: vi.fn().mockResolvedValue(undefined),
  setAllQuickRulesEnabled: vi.fn().mockResolvedValue(2),
  mutate: vi.fn(),
  quickRules: {
    enabled: true,
    rules: [
      {
        id: 'qr-1',
        type: 'DOMAIN-SUFFIX',
        value: 'openai.com',
        target: 'Proxy',
        enabled: true,
        noResolve: false,
        source: 'manual',
        createdAt: 1,
        updatedAt: 1
      },
      {
        id: 'qr-2',
        type: 'IP-CIDR',
        value: '1.1.1.1/32',
        target: 'DIRECT',
        enabled: true,
        noResolve: true,
        source: 'manual',
        createdAt: 2,
        updatedAt: 2
      }
    ]
  },
  groups: [],
  disabledRules: {}
}))

vi.mock('@renderer/hooks/use-rules', () => ({
  useRules: () => ({ rules: mocks.rules, mutate: mocks.mutate })
}))
vi.mock('@renderer/hooks/use-groups', () => ({ useGroups: () => ({ groups: mocks.groups }) }))
vi.mock('swr', () => ({
  default: (key: unknown) => ({
    data:
      key === 'mihomoRuleProviders'
        ? mocks.providers
        : Array.isArray(key) && key[0] === 'quickRules'
          ? mocks.quickRules
          : undefined,
    mutate: mocks.mutate
  })
}))
vi.mock('@renderer/store/use-rules-store', () => ({
  useRulesStore: <T,>(
    selector?: (state: {
      disabledRules: Record<number, boolean>
      setRuleDisabledBatch: ReturnType<typeof vi.fn>
      toggleRuleDisabled: ReturnType<typeof vi.fn>
    }) => T
  ) => {
    const state = {
      disabledRules: mocks.disabledRules,
      setRuleDisabledBatch: vi.fn(),
      toggleRuleDisabled: vi.fn()
    }
    return selector ? selector(state) : state
  }
}))
vi.mock('@renderer/api/mihomo', () => ({
  getRuntimeConfig: vi.fn(),
  mihomoRuleProviders: vi.fn(),
  mihomoToggleRuleDisabled: mocks.toggle,
  mihomoUpdateRuleProviders: mocks.updateRuleProvider
}))
vi.mock('@renderer/api/quick-rules', () => ({
  GLOBAL_QUICK_RULES_PROFILE_ID: 'global',
  getQuickRules: vi.fn(),
  removeQuickRule: vi.fn(),
  reorderQuickRules: vi.fn().mockResolvedValue(undefined),
  setAllQuickRulesEnabled: mocks.setAllQuickRulesEnabled,
  updateQuickRule: vi.fn()
}))
vi.mock('@renderer/utils/ipc-channels', () => ({
  ON: { quickRulesConfigUpdated: 'quick-rules-updated' },
  onIpc: () => () => {}
}))
vi.mock('@renderer/utils/notify', () => ({ notifyError: vi.fn(), notifySuccess: vi.fn() }))
vi.mock('@renderer/i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@renderer/components/base/base-page', () => ({
  default: ({ children }: React.PropsWithChildren) => <div>{children}</div>
}))
vi.mock('@renderer/components/rules/quick-rule-editor-modal', () => ({ default: () => null }))
vi.mock('@renderer/components/rules/local-rule-item', () => ({ default: () => null }))
vi.mock('@renderer/components/base/base-confirm', () => ({ default: () => null }))
vi.mock('@renderer/components/resources/geo-data', () => ({ default: () => null }))
vi.mock('@renderer/components/resources/viewer', () => ({ default: () => null }))
vi.mock('@renderer/components/rules/remote-rule-item', () => ({
  default: ({
    rule,
    provider,
    onToggle
  }: {
    rule?: ControllerRulesDetail
    provider?: ControllerRuleProviderDetail
    onToggle?: () => void
  }) => (
    <div data-testid="remote-rule">
      <span>{provider?.name}</span>
      <span>{rule?.proxy}</span>
      <button onClick={onToggle}>Toggle {provider?.name}</button>
    </div>
  )
}))
vi.mock('react-virtuoso', () => ({
  Virtuoso: ({
    data,
    itemContent
  }: {
    data: unknown[]
    itemContent: (index: number, item: unknown) => React.ReactNode
  }) => (
    <>
      {data.map((item, index) => (
        // eslint-disable-next-line @eslint-react/no-array-index-key -- This stateless virtualizer mock exposes the production index callback.
        <React.Fragment key={index}>{itemContent(index, item)}</React.Fragment>
      ))}
    </>
  )
}))

beforeEach(() => vi.clearAllMocks())
afterEach(cleanup)

function openRemoteRules() {
  render(
    <HeroUIProvider>
      <RulesPage />
    </HeroUIProvider>
  )
  fireEvent.click(screen.getByRole('tab', { name: 'page.rules.remote' }))
  return screen.getByRole('textbox', { name: 'common.filter' })
}

it('hides non-routing providers and keeps used providers searchable by format', () => {
  const input = openRemoteRules()
  expect(screen.getAllByTestId('remote-rule')).toHaveLength(1)
  expect(screen.getByText('shared-provider')).toBeTruthy()
  expect(screen.queryByText('unused')).toBeNull()
  fireEvent.change(input, { target: { value: 'mrs' } })
  expect(screen.getAllByTestId('remote-rule')).toHaveLength(1)
  expect(screen.getByText('FirstGroup')).toBeTruthy()
  fireEvent.change(input, { target: { value: 'yaml' } })
  expect(screen.queryAllByTestId('remote-rule')).toHaveLength(0)
  expect(screen.getByText('rules.noMatchedRemote')).toBeTruthy()
})

it('finds later rules using the same provider and toggles the matched runtime index', async () => {
  const input = openRemoteRules()
  fireEvent.change(input, { target: { value: 'SecondGroup' } })
  expect(screen.getAllByTestId('remote-rule')).toHaveLength(1)
  expect(screen.getByText('SecondGroup')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Toggle shared-provider' }))
  await waitFor(() => expect(mocks.toggle).toHaveBeenCalledWith({ 1: true }))
  fireEvent.change(input, { target: { value: 'not-a-match' } })
  expect(screen.queryAllByTestId('remote-rule')).toHaveLength(0)
  expect(screen.getByText('rules.noMatchedRemote')).toBeTruthy()
})

it('copies local quick rules as YAML snippet and supports batch disable all', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined)
  Object.assign(navigator, { clipboard: { writeText } })

  render(
    <HeroUIProvider>
      <RulesPage />
    </HeroUIProvider>
  )

  fireEvent.click(screen.getByRole('button', { name: 'page.rules.copyYaml' }))
  await waitFor(() => {
    expect(writeText).toHaveBeenCalledWith(
      'rules:\n  - DOMAIN-SUFFIX,openai.com,Proxy\n  - IP-CIDR,1.1.1.1/32,DIRECT,no-resolve'
    )
  })

  fireEvent.click(screen.getByRole('button', { name: 'page.rules.disableAll' }))
  await waitFor(() => {
    expect(mocks.setAllQuickRulesEnabled).toHaveBeenCalledWith('global', false)
  })
})

it('limits concurrent rule provider updates and batches mutate on updateAll', async () => {
  const originalProviders = mocks.providers
  mocks.providers = {
    providers: {
      p1: { name: 'p1', format: 'mrs', vehicleType: 'HTTP' },
      p2: { name: 'p2', format: 'mrs', vehicleType: 'HTTP' },
      p3: { name: 'p3', format: 'mrs', vehicleType: 'HTTP' },
      p4: { name: 'p4', format: 'mrs', vehicleType: 'HTTP' },
      p5: { name: 'p5', format: 'mrs', vehicleType: 'HTTP' },
      p6: { name: 'p6', format: 'mrs', vehicleType: 'HTTP' }
    }
  } as unknown as typeof mocks.providers

  let inFlight = 0
  let maxInFlight = 0
  const resolvers: Array<() => void> = []
  mocks.updateRuleProvider.mockImplementation(
    () =>
      new Promise<void>((resolve) => {
        inFlight += 1
        maxInFlight = Math.max(maxInFlight, inFlight)
        resolvers.push(() => {
          inFlight -= 1
          resolve()
        })
      })
  )

  try {
    openRemoteRules()
    fireEvent.click(screen.getByRole('button', { name: 'common.updateAll' }))

    await waitFor(() => expect(resolvers).toHaveLength(4))
    expect(maxInFlight).toBe(4)
    expect(mocks.mutate).not.toHaveBeenCalled()

    resolvers.splice(0, 2).forEach((resolve) => resolve())
    await waitFor(() => expect(mocks.updateRuleProvider).toHaveBeenCalledTimes(6))
    expect(maxInFlight).toBe(4)
    expect(mocks.mutate).not.toHaveBeenCalled()

    while (resolvers.length > 0) {
      resolvers.shift()!()
    }
    await waitFor(() => expect(mocks.mutate).toHaveBeenCalledTimes(1))
  } finally {
    mocks.providers = originalProviders
    mocks.updateRuleProvider.mockReset()
    mocks.updateRuleProvider.mockResolvedValue(undefined)
  }
})
