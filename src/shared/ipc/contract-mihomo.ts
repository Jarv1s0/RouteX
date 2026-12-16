import type { GeoDataKey, GeoDataStatusItem } from './contract-types'

export interface MihomoIpcInvokeContract {
  ensureMihomoCoreAvailable: {
    args: [core: 'mihomo' | 'mihomo-alpha', refresh?: boolean]
    result: string
  }
  checkMihomoLatestVersion: { args: [isAlpha: boolean]; result: string | null }
  mihomoChangeProxy: { args: [group: string, proxy: string]; result: ControllerProxiesDetail }
  mihomoCloseAllConnections: { args: [group?: string]; result: void }
  mihomoCloseConnection: { args: [id: string]; result: void }
  mihomoConfig: { args: []; result: ControllerConfigs }
  mihomoConnections: { args: []; result: ControllerConnections }
  mihomoDnsQuery: { args: [name: string, type: string]; result: { Answer?: { data: string }[] } }
  mihomoGroupDelay: { args: [group: string, url?: string]; result: ControllerGroupDelay }
  mihomoGroups: { args: []; result: ControllerMixedGroup[] }
  mihomoProxies: { args: []; result: ControllerProxies }
  mihomoProxyDelay: { args: [proxy: string, url?: string]; result: ControllerProxiesDelay }
  mihomoProxyProviders: { args: []; result: ControllerProxyProviders }
  mihomoRuleProviders: { args: []; result: ControllerRuleProviders }
  mihomoRules: { args: []; result: ControllerRules }
  mihomoToggleRuleDisabled: { args: [data: Record<number, boolean>]; result: void }
  mihomoUnfixedProxy: { args: [group: string]; result: ControllerProxiesDetail }
  mihomoUpdateProxyProviders: { args: [name: string]; result: void }
  mihomoUpdateRuleProviders: { args: [name: string]; result: void }
  mihomoUpgrade: { args: []; result: void }
  mihomoUpgradeGeo: { args: []; result: void }
  mihomoUpgradeGeoFile: {
    args: [file: GeoDataKey, url: string]
    result: void
  }
  getGeoDataStatus: { args: []; result: GeoDataStatusItem[] }
  importGeoDataFile: { args: [file: GeoDataKey, sourcePath: string]; result: void }
  cancelGeoDataDownload: { args: [file?: GeoDataKey]; result: void }
  mihomoUpgradeUI: { args: []; result: void }
  mihomoVersion: { args: []; result: ControllerVersion }
  patchMihomoConfig: { args: [patch: Partial<MihomoConfig>]; result: void }
  reloadCoreConfig: { args: [closeConnections?: boolean]; result: void }
  restartCore: {
    args: [config?: Partial<MihomoConfig>]
    result: { controller?: string; secret?: string } | undefined
  }
}
