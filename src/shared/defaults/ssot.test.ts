import { describe, expect, it } from 'vitest'
import appDefaultsJson from './app-defaults.json'
import runtimeDefaultsJson from './runtime-defaults.json'
import sysproxyDefaultsJson from './sysproxy-defaults.json'
import {
  DEFAULT_AUTO_SET_DNS_MODE,
  DEFAULT_DELAY_TEST_CONCURRENCY,
  DEFAULT_DELAY_TEST_TIMEOUT,
  DEFAULT_DELAY_TEST_URL,
  DEFAULT_DELAY_THRESHOLDS,
  MIN_CONNECTION_INTERVAL_MS,
  createDefaultAppConfig
} from './app'
import {
  DEFAULT_KEEP_ALIVE_IDLE,
  DEFAULT_KEEP_ALIVE_INTERVAL,
  DEFAULT_MIXED_PORT,
  createDefaultControledMihomoConfig,
  getDefaultTunDevice
} from './runtime'
import { DEFAULT_PAC_SCRIPT, getDefaultSysproxyBypass } from './sysproxy'

describe('shared JSON defaults SSOT', () => {
  it('aligns app defaults and drift fixes with app-defaults.json', () => {
    const winDefault = createDefaultAppConfig('win32')
    expect(winDefault.connectionInterval).toBe(500)
    expect(MIN_CONNECTION_INTERVAL_MS).toBe(500)
    expect(winDefault.autoCloseConnection).toBe(true)
    expect(DEFAULT_AUTO_SET_DNS_MODE).toBe('exec')
    expect(DEFAULT_DELAY_TEST_URL).toBe(appDefaultsJson.limits.defaultDelayTestUrl)
    expect(DEFAULT_DELAY_TEST_TIMEOUT).toBe(appDefaultsJson.limits.delayTestTimeoutMs.default)
    expect(DEFAULT_DELAY_TEST_CONCURRENCY).toBe(
      appDefaultsJson.limits.delayTestConcurrency.default
    )
    expect(DEFAULT_DELAY_THRESHOLDS).toEqual(appDefaultsJson.limits.delayThresholds)
    expect(winDefault.hosts).not.toBe(appDefaultsJson.defaults.hosts)
  })

  it('aligns controlled mihomo runtime defaults across platforms without aliasing', () => {
    const darwin = createDefaultControledMihomoConfig('darwin')
    const win32 = createDefaultControledMihomoConfig('win32')

    expect(DEFAULT_MIXED_PORT).toBe(runtimeDefaultsJson.controlled['mixed-port'])
    expect(DEFAULT_KEEP_ALIVE_IDLE).toBe(0)
    expect(DEFAULT_KEEP_ALIVE_INTERVAL).toBe(0)
    expect(darwin.tun?.device).toBeUndefined()
    expect(getDefaultTunDevice('darwin')).toBeUndefined()
    expect(win32.tun?.device).toBe('mihomo')
    expect(darwin.dns).not.toBe(win32.dns)
  })

  it('provides platform-specific sysproxy bypass lists and PAC template', () => {
    expect(DEFAULT_PAC_SCRIPT).toBe(sysproxyDefaultsJson.pacScript)
    expect(getDefaultSysproxyBypass('linux')).toEqual(sysproxyDefaultsJson.bypass.linux)
    expect(getDefaultSysproxyBypass('darwin')).toEqual(sysproxyDefaultsJson.bypass.darwin)
    expect(getDefaultSysproxyBypass('win32')).toEqual(sysproxyDefaultsJson.bypass.win32)
  })
})
