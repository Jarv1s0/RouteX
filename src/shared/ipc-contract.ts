import type { IpcInvokeChannel } from './ipc'
import type { ConfigIpcInvokeContract } from './ipc/contract-config'
import type { MihomoIpcInvokeContract } from './ipc/contract-mihomo'
import type { NetworkIpcInvokeContract } from './ipc/contract-network'
import type { SystemIpcInvokeContract } from './ipc/contract-system'

export type {
  AiDiagnosticBundleResult,
  AiDiagnosticRedactionStats,
  ConfigPatch,
  ConfigChange,
  TrafficStats,
  NetworkHealthStats,
  ThemeEntry,
  ServiceStatusValue
} from './ipc/contract-types'

export interface IpcInvokeContract
  extends
    ConfigIpcInvokeContract,
    MihomoIpcInvokeContract,
    NetworkIpcInvokeContract,
    SystemIpcInvokeContract {}

type MissingContractChannels = Exclude<IpcInvokeChannel, keyof IpcInvokeContract>
type ExtraContractChannels = Exclude<keyof IpcInvokeContract, IpcInvokeChannel>
const _assertExactContractParity: [MissingContractChannels, ExtraContractChannels] extends [
  never,
  never
]
  ? true
  : never = true
void _assertExactContractParity
