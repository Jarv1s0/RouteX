import type {
  NetworkHealthStats,
  ServiceStatusValue,
  ThemeEntry,
  TrafficStats
} from './contract-types'

export interface SystemIpcInvokeContract {
  cancelUpdate: { args: []; result: void }
  checkCorePermission: { args: []; result: { mihomo: boolean; 'mihomo-alpha': boolean } }
  checkElevateTask: { args: []; result: boolean }
  checkUpdate: { args: []; result: AppVersion | undefined }
  clearTrafficStats: { args: []; result: void }
  closeFloatingWindow: { args: []; result: void }
  closeMainWindow: { args: []; result: void }
  closeTrayIcon: { args: []; result: void }
  copyEnv: { args: [type: 'bash' | 'cmd' | 'powershell' | 'nushell']; result: void }
  createHeapSnapshot: { args: []; result: string }
  deleteElevateTask: { args: []; result: void }
  downloadAndInstallUpdate: { args: [version: string]; result: void }
  fetchThemes: { args: []; result: void }
  findSystemMihomo: { args: []; result: string[] }
  getAppName: { args: [appPath: string]; result: string }
  getAppUptime: { args: []; result: number }
  getControllerUrl: { args: []; result: string | null }
  getCurrentProfileStr: { args: []; result: string }
  getFilePath: { args: [ext: string[]]; result: string[] | undefined }
  getGistUrl: { args: []; result: string }
  getIconDataURL: { args: [appPath: string]; result: string }
  getIconDataURLs: { args: [appPaths: string[]]; result: Record<string, string> }
  getImageDataURL: { args: [url: string]; result: string }
  getInterfaces: { args: []; result: Record<string, NetworkInterfaceInfo[]> }
  getNetworkHealthStats: { args: []; result: NetworkHealthStats }
  getOverrideProfileStr: { args: []; result: string }
  getRawProfileStr: { args: []; result: string }
  getRuntimeConfig: { args: []; result: Partial<MihomoConfig> }
  getRuntimeConfigStr: { args: []; result: string }
  getTrafficStats: { args: []; result: TrafficStats }
  getUserAgent: { args: []; result: string }
  getVersion: { args: []; result: string }
  initService: { args: [arg?: unknown]; result: void }
  installService: { args: []; result: void }
  isAlwaysOnTop: { args: []; result: boolean }
  listWebdavBackups: { args: []; result: string[] }
  mainWindowReady: { args: []; result: void }
  manualGrantCorePermition: { args: [cores?: ('mihomo' | 'mihomo-alpha')[]]; result: void }
  notDialogQuit: { args: []; result: void }
  openDevTools: { args: []; result: void }
  openExternalUrl: { args: [url: string]; result: void }
  openFile: { args: [type: 'profile' | 'override', id: string, ext?: 'yaml' | 'js']; result: void }
  openConfigDir: { args: []; result: void }
  openUWPTool: { args: []; result: void }
  platform: { args: []; result: NodeJS.Platform }
  quitApp: { args: []; result: void }
  quitWithoutCore: { args: []; result: void }
  readTextFile: { args: [filePath: string]; result: string }
  readTheme: { args: [theme: string]; result: string }
  registerShortcut: { args: [oldShortcut: string, newShortcut: string, action: string]; result: boolean }
  relaunchApp: { args: []; result: void }
  resetAppConfig: { args: []; result: void }
  resolveThemes: { args: []; result: ThemeEntry[] }
  restartService: { args: []; result: void }
  revokeCorePermission: { args: [cores?: ('mihomo' | 'mihomo-alpha')[]]; result: void }
  saveFile: { args: [content: string, defaultName: string, ext: string]; result: boolean }
  serviceStatus: { args: []; result: ServiceStatusValue }
  setAlwaysOnTop: { args: [alwaysOnTop: boolean]; result: void }
  setDockVisible: { args: [visible: boolean]; result: void }
  setNativeTheme: { args: [theme: 'system' | 'light' | 'dark']; result: void }
  setupFirewall: { args: []; result: void }
  showContextMenu: { args: []; result: void }
  showFloatingWindow: { args: []; result: void }
  showMainWindow: { args: []; result: void }
  showTrayIcon: { args: []; result: void }
  startNetworkDetection: { args: []; result: void }
  startNetworkHealthMonitor: { args: []; result: void }
  startService: { args: []; result: void }
  stopNetworkDetection: { args: []; result: void }
  stopNetworkHealthMonitor: { args: []; result: void }
  stopService: { args: []; result: void }
  testServiceConnection: { args: []; result: boolean }
  triggerMainWindow: { args: []; result: void }
  triggerSysProxy: { args: [enable: boolean, onlyActiveDevice: boolean]; result: void }
  uninstallService: { args: []; result: void }
  webdavBackup: { args: []; result: boolean }
  webdavDelete: { args: [filename: string]; result: void }
  webdavRestore: { args: [filename: string]; result: void }
  windowMax: { args: []; result: void }
  windowMin: { args: []; result: void }
  writeTheme: { args: [theme: string, css: string]; result: void }
}
