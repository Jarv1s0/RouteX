import { describe, expect, it } from 'vitest'
import { countRuleProviderRules, hasPendingRuleProviderCounts } from './rule-card-counts'
import {
  computeRuleCardMetrics,
  createInitialStartupPollState,
  evaluateStartupPollStep
} from '../hooks/rule-card-counts-model'

describe('rule-card-counts', () => {
  it('falls back to RULE-SET size while provider ruleCount is still empty', () => {
    const providers = {
      ad: { name: 'ad', ruleCount: 0 },
      google: { name: 'google', ruleCount: 6 }
    }
    const rules = [
      { type: 'RULE-SET', payload: 'ad', size: 120 },
      { type: 'RuleSet', payload: 'google', size: 8 }
    ]

    expect(countRuleProviderRules(providers, rules, [])).toBe(126)
    expect(hasPendingRuleProviderCounts(providers, rules)).toBe(false)
  })

  it('does not count disabled RULE-SET providers', () => {
    const providers = {
      ad: { name: 'ad', ruleCount: 120 },
      google: { name: 'google', ruleCount: 6 }
    }
    const rules = [
      { type: 'RULE-SET', payload: 'ad', size: 120 },
      { type: 'RULE-SET', payload: 'google', size: 6 }
    ]

    expect(countRuleProviderRules(providers, rules, [0])).toBe(6)
  })

  it('keeps startup polling when neither provider ruleCount nor RULE-SET size is ready', () => {
    const providers = {
      ad: { name: 'ad', ruleCount: 0 }
    }
    const rules = [{ type: 'RULE-SET', payload: 'ad', size: 0 }]

    expect(countRuleProviderRules(providers, rules, [])).toBe(0)
    expect(hasPendingRuleProviderCounts(providers, rules)).toBe(true)
  })

  it('computes manual rule counts with quick rules and evaluates startup poll stability', () => {
    const metrics = computeRuleCardMetrics({
      providerMap: {
        geo: { name: 'geo', ruleCount: 10, updatedAt: '1', vehicleType: 'HTTP' }
      },
      rules: [{ type: 'RULE-SET', payload: 'geo', size: 10, proxy: 'DIRECT' }],
      disabledRules: {},
      runtimeConfig: {
        proxies: [{ name: 'Proxy' }],
        'proxy-groups': [{ name: 'Proxy' }],
        rules: ['DOMAIN,example.com,Proxy', 'MATCH,DIRECT']
      },
      quickRulesData: {
        enabled: true,
        rules: [
          {
            id: 'q1',
            type: 'DOMAIN',
            value: 'example.com',
            target: 'Proxy',
            enabled: true,
            source: 'manual',
            createdAt: 1,
            updatedAt: 1
          }
        ]
      }
    })

    expect(metrics.providerCount).toBe(1)
    expect(metrics.ruleCount).toBe(12)
    expect(metrics.updatableProviderNames).toEqual(['geo'])

    const first = evaluateStartupPollStep({
      hasAllSources: true,
      providerMap: { geo: { name: 'geo', ruleCount: 10, updatedAt: '1', vehicleType: 'HTTP' } },
      rules: [{ type: 'RULE-SET', payload: 'geo', size: 10, proxy: 'DIRECT' }],
      startupCountsReady: false,
      cachedCounts: null,
      pendingCommitReason: 'initial',
      metrics,
      state: createInitialStartupPollState()
    })
    expect(first.schedulePoll).toBe(true)
    expect(first.commitCounts).toBeNull()

    const second = evaluateStartupPollStep({
      hasAllSources: true,
      providerMap: { geo: { name: 'geo', ruleCount: 10, updatedAt: '1', vehicleType: 'HTTP' } },
      rules: [{ type: 'RULE-SET', payload: 'geo', size: 10, proxy: 'DIRECT' }],
      startupCountsReady: false,
      cachedCounts: null,
      pendingCommitReason: 'initial',
      metrics,
      state: first.nextState
    })
    expect(second.markReady).toBe(true)
    expect(second.commitCounts).toEqual({
      providerCount: 1,
      ruleCount: 12,
      providerSignature: metrics.providerSignature
    })
  })
})
