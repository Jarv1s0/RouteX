import appDefaultsJson from './app-defaults.json'

export const DEFAULT_CUSTOM_THEME = appDefaultsJson.defaults.customTheme
export const DEFAULT_SIDER_WIDTH = appDefaultsJson.defaults.siderWidth
export const DEFAULT_DELAY_THRESHOLDS = { ...appDefaultsJson.limits.delayThresholds }

export const MIN_CONNECTION_INTERVAL_MS = appDefaultsJson.limits.minConnectionIntervalMs
export const DEFAULT_AUTO_SET_DNS_MODE = appDefaultsJson.limits.defaultAutoSetDnsMode as
  | 'none'
  | 'exec'
  | 'service'
export const DEFAULT_DELAY_TEST_URL = appDefaultsJson.limits.defaultDelayTestUrl

export const DEFAULT_DELAY_TEST_CONCURRENCY = appDefaultsJson.limits.delayTestConcurrency.default
export const MIN_DELAY_TEST_CONCURRENCY = appDefaultsJson.limits.delayTestConcurrency.min
export const MAX_DELAY_TEST_CONCURRENCY = appDefaultsJson.limits.delayTestConcurrency.max

export const DEFAULT_DELAY_TEST_TIMEOUT = appDefaultsJson.limits.delayTestTimeoutMs.default
export const MIN_DELAY_TEST_TIMEOUT = appDefaultsJson.limits.delayTestTimeoutMs.min
export const MAX_DELAY_TEST_TIMEOUT = appDefaultsJson.limits.delayTestTimeoutMs.max

function isLegacyWindowsBuild(osRelease?: string): boolean {
  if (!osRelease) {
    return false
  }

  const build = parseInt(osRelease.split('.')[2] || '', 10)
  return Number.isFinite(build) && build <= 20000
}

export function createDefaultAppConfig(platform: NodeJS.Platform, osRelease?: string): AppConfig {
  const { defaults } = appDefaultsJson
  return {
    ...defaults,
    core: defaults.core as AppConfig['core'],
    updateChannel: defaults.updateChannel as AppConfig['updateChannel'],
    appTheme: defaults.appTheme as AppConfig['appTheme'],
    language: defaults.language as AppConfig['language'],
    proxyCols: defaults.proxyCols as AppConfig['proxyCols'],
    connectionDirection: defaults.connectionDirection as AppConfig['connectionDirection'],
    connectionOrderBy: defaults.connectionOrderBy as AppConfig['connectionOrderBy'],
    proxyDisplayOrder: defaults.proxyDisplayOrder as AppConfig['proxyDisplayOrder'],
    proxyDisplayLayout: defaults.proxyDisplayLayout as AppConfig['proxyDisplayLayout'],
    groupDisplayLayout: defaults.groupDisplayLayout as AppConfig['groupDisplayLayout'],
    autoLightweightMode: defaults.autoLightweightMode as AppConfig['autoLightweightMode'],
    hosts: [...defaults.hosts],
    safePaths: [...defaults.safePaths],
    sysProxy: {
      enable: defaults.sysProxy.enable,
      mode: defaults.sysProxy.mode as NonNullable<AppConfig['sysProxy']>['mode']
    },
    disableGPU: platform === 'win32' && isLegacyWindowsBuild(osRelease)
  }
}
