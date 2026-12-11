import sysproxyDefaultsJson from './sysproxy-defaults.json'

export const DEFAULT_PAC_SCRIPT = sysproxyDefaultsJson.pacScript

export function getDefaultSysproxyBypass(platform: NodeJS.Platform): string[] {
  if (platform === 'linux') {
    return [...sysproxyDefaultsJson.bypass.linux]
  }
  if (platform === 'darwin') {
    return [...sysproxyDefaultsJson.bypass.darwin]
  }
  return [...sysproxyDefaultsJson.bypass.win32]
}
