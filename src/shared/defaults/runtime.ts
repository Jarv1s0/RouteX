import runtimeDefaultsJson from './runtime-defaults.json'

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

export const DEFAULT_MIXED_PORT = runtimeDefaultsJson.controlled['mixed-port']
export const DEFAULT_KEEP_ALIVE_IDLE = runtimeDefaultsJson.controlled['keep-alive-idle']
export const DEFAULT_KEEP_ALIVE_INTERVAL = runtimeDefaultsJson.controlled['keep-alive-interval']
export const DEFAULT_GEOX_URL = cloneJson(runtimeDefaultsJson.controlled['geox-url']) as Record<
  'geoip' | 'geosite' | 'mmdb' | 'asn',
  string
>

export function getDefaultTunDevice(platform: NodeJS.Platform): string | undefined {
  return platform === 'darwin' ? undefined : runtimeDefaultsJson.controlled.tun.device
}

export function getDefaultDnsConfig(): NonNullable<MihomoConfig['dns']> {
  return cloneJson(runtimeDefaultsJson.controlled.dns) as NonNullable<MihomoConfig['dns']>
}

export function getDefaultSnifferConfig(): NonNullable<MihomoConfig['sniffer']> {
  return cloneJson(runtimeDefaultsJson.controlled.sniffer) as NonNullable<MihomoConfig['sniffer']>
}

export function createDefaultControledMihomoConfig(
  platform: NodeJS.Platform
): Partial<MihomoConfig> {
  const controlled = cloneJson(runtimeDefaultsJson.controlled) as Partial<MihomoConfig>
  if (controlled.tun) {
    controlled.tun.device = getDefaultTunDevice(platform)
  }
  return controlled
}

export const defaultProfileConfig: ProfileConfig = cloneJson(runtimeDefaultsJson.profileConfig)

export const defaultOverrideConfig: OverrideConfig = cloneJson(runtimeDefaultsJson.overrideConfig)

export const defaultProfile: Partial<MihomoConfig> = cloneJson(runtimeDefaultsJson.emptyProfile)
