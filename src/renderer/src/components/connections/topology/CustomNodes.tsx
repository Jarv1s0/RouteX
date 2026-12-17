import { memo } from 'react'
import { Handle, Position, type NodeProps } from '@xyflow/react'
import { Card, Avatar } from '@heroui/react'
import { useI18n } from '@renderer/i18n'

const TOPOLOGY_NODE_SURFACE =
  'bg-white/85 dark:bg-[#1A1E26]/92 backdrop-blur-md hover:bg-white dark:hover:bg-[#222730]/96'

interface ThemeClasses {
  hex: string
  text: string
  ring: string
  shadow: string
  bg: string
  badgeShadow: string
}

interface SourceNodeData extends Record<string, unknown> {
  name: string
  detail?: string
  displayIcon?: boolean
  iconUrl?: string
  uploadSpeed?: number
  downloadSpeed?: number
  count?: number
}

interface NamedNodeData extends Record<string, unknown> {
  name: string
  detail?: string
}

interface ExitNodeData extends NamedNodeData {
  uploadSpeed?: number
  downloadSpeed?: number
  policyGroups?: string[]
}

const createThemeClasses = (
  hex: string,
  text: string,
  ring: string,
  shadow: string,
  bg: string,
  badgeShadow: string
): ThemeClasses => ({
  hex,
  text,
  ring,
  shadow,
  bg,
  badgeShadow
})

// Common function
const formatBytes = (bytes: number) => {
  if (!bytes || bytes === 0) return '0 B'
  const k = 1024
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i]
}

const getThemeClasses = (name: string, defaultColor: string): ThemeClasses => {
  if (!name) return createThemeClasses(defaultColor, '', '', '', '', '')

  const upper = name.toUpperCase()
  if (upper.includes('DIRECT'))
    return createThemeClasses(
      '#34d399',
      'text-emerald-600 dark:text-emerald-400',
      'border-emerald-500/40 dark:border-emerald-400/26',
      'shadow-[0_4px_16px_rgba(34,197,94,0.12)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_6px_18px_rgba(0,0,0,0.42)]',
      'bg-emerald-500',
      'shadow-[0_4px_12px_rgba(34,197,94,0.24)]'
    )
  if (upper.includes('REJECT'))
    return createThemeClasses(
      '#e57373',
      'text-red-600 dark:text-[#d69a94]',
      'border-red-500/40 dark:border-[#d69a94]/28',
      'shadow-[0_4px_16px_rgba(239,68,68,0.12)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_6px_18px_rgba(0,0,0,0.42)]',
      'bg-red-500',
      'shadow-[0_4px_12px_rgba(239,68,68,0.24)]'
    )
  if (
    upper.includes('PROXY') ||
    upper.includes('香港') ||
    upper.includes('HK') ||
    upper.includes('HONG KONG') ||
    upper.includes('美国') ||
    upper.includes('US') ||
    upper.includes('UNITED STATES') ||
    upper.includes('日本') ||
    upper.includes('JP') ||
    upper.includes('JAPAN') ||
    upper.includes('台湾') ||
    upper.includes('TW') ||
    upper.includes('TAIWAN') ||
    upper.includes('狮城') ||
    upper.includes('新加坡') ||
    upper.includes('SG') ||
    upper.includes('SINGAPORE') ||
    upper.includes('韩国') ||
    upper.includes('KR') ||
    upper.includes('KOREA') ||
    upper.includes('节点')
  )
    return createThemeClasses(
      '#f59e0b',
      'text-amber-600 dark:text-amber-300',
      'border-amber-500/40 dark:border-amber-400/26',
      'shadow-[0_4px_16px_rgba(245,158,11,0.12)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_6px_18px_rgba(0,0,0,0.42)]',
      'bg-amber-500',
      'shadow-[0_4px_12px_rgba(245,158,11,0.24)]'
    )
  if (upper.includes('AI') || upper.includes('GPT') || upper.includes('CLAUDE'))
    return createThemeClasses(
      '#a799e2',
      'text-purple-600 dark:text-[#b4a7eb]',
      'border-purple-500/40 dark:border-[#a799e2]/28',
      'shadow-[0_4px_16px_rgba(168,85,247,0.12)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_6px_18px_rgba(0,0,0,0.42)]',
      'bg-purple-500',
      'shadow-[0_4px_12px_rgba(168,85,247,0.24)]'
    )
  if (upper.includes('GOOGLE') || upper.includes('YOUTUBE'))
    return createThemeClasses(
      '#60a5fa',
      'text-blue-600 dark:text-blue-400',
      'border-blue-500/40 dark:border-blue-400/26',
      'shadow-[0_4px_16px_rgba(59,130,246,0.12)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_6px_18px_rgba(0,0,0,0.42)]',
      'bg-blue-500',
      'shadow-[0_4px_12px_rgba(59,130,246,0.24)]'
    )
  if (upper.includes('APPLE'))
    return createThemeClasses(
      '#94a3b8',
      'text-slate-700 dark:text-slate-200',
      'border-slate-500/40 dark:border-white/15',
      'shadow-[0_4px_16px_rgba(100,116,139,0.12)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_6px_18px_rgba(0,0,0,0.42)]',
      'bg-slate-500',
      'shadow-[0_4px_12px_rgba(100,116,139,0.24)]'
    )
  if (upper.includes('TELEGRAM'))
    return createThemeClasses(
      '#38bdf8',
      'text-sky-600 dark:text-sky-400',
      'border-sky-500/40 dark:border-sky-400/26',
      'shadow-[0_4px_16px_rgba(14,165,233,0.12)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_6px_18px_rgba(0,0,0,0.42)]',
      'bg-sky-500',
      'shadow-[0_4px_12px_rgba(14,165,233,0.24)]'
    )
  if (upper.includes('NETFLIX') || upper.includes('SPOTIFY'))
    return createThemeClasses(
      '#fb7185',
      'text-rose-600 dark:text-rose-300',
      'border-rose-500/40 dark:border-rose-400/26',
      'shadow-[0_4px_16px_rgba(244,63,94,0.12)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_6px_18px_rgba(0,0,0,0.42)]',
      'bg-rose-500',
      'shadow-[0_4px_12px_rgba(244,63,94,0.24)]'
    )
  if (upper.includes('GITHUB') || upper.includes('MICROSOFT'))
    return createThemeClasses(
      '#38c6d9',
      'text-cyan-600 dark:text-[#38c6d9]',
      'border-cyan-500/40 dark:border-[#38c6d9]/26',
      'shadow-[0_4px_16px_rgba(6,182,212,0.12)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_6px_18px_rgba(0,0,0,0.42)]',
      'bg-cyan-500',
      'shadow-[0_4px_12px_rgba(6,182,212,0.24)]'
    )

  // Default colors mapped by base defaults
  if (defaultColor === '#8b5cf6')
    return createThemeClasses(
      '#a799e2',
      'text-violet-600 dark:text-[#b4a7eb]',
      'border-violet-500/40 dark:border-[#a799e2]/26',
      'shadow-[0_4px_16px_rgba(139,92,246,0.12)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_6px_18px_rgba(0,0,0,0.42)]',
      'bg-violet-500',
      'shadow-[0_4px_12px_rgba(139,92,246,0.24)]'
    )
  if (defaultColor === '#3b82f6')
    return createThemeClasses(
      '#60a5fa',
      'text-blue-600 dark:text-blue-400',
      'border-blue-500/40 dark:border-blue-400/26',
      'shadow-[0_4px_16px_rgba(59,130,246,0.12)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_6px_18px_rgba(0,0,0,0.42)]',
      'bg-blue-500',
      'shadow-[0_4px_12px_rgba(59,130,246,0.24)]'
    )
  if (defaultColor === '#10b981')
    return createThemeClasses(
      '#34d399',
      'text-emerald-600 dark:text-emerald-400',
      'border-emerald-500/55 dark:border-emerald-400/32',
      'shadow-[0_0_20px_rgba(16,185,129,0.18)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_8px_22px_rgba(0,0,0,0.48)]',
      'bg-emerald-500',
      'shadow-[0_4px_12px_rgba(16,185,129,0.24)]'
    )

  return createThemeClasses(
    defaultColor,
    'text-foreground',
    'border-default-500/40 dark:border-white/12',
    'shadow-sm dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_6px_18px_rgba(0,0,0,0.42)]',
    'bg-default-500',
    'shadow-md'
  )
}

export const SourceNode = memo(function SourceNode({ data }: NodeProps) {
  const { t } = useI18n()
  const {
    name: processName,
    detail,
    displayIcon = true,
    iconUrl,
    uploadSpeed = 0,
    downloadSpeed = 0,
    count = 0
  } = data as SourceNodeData
  const name = processName || t('common.unknown')

  return (
    <Card
      className={`w-[240px] h-[80px] ${TOPOLOGY_NODE_SURFACE} border border-sky-400/45 dark:border-sky-400/28 shadow-[0_4px_20px_rgba(14,165,233,0.12)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_8px_22px_rgba(0,0,0,0.44)] relative overflow-visible p-2 transition-[background-color,border-color,box-shadow] motion-reduce:transition-none`}
      radius="md"
    >
      {count > 0 && (
        <div className="absolute -top-2.5 -right-2.5 bg-sky-500 dark:bg-[#2574C8] border border-white/25 dark:border-white/15 text-white text-[11px] font-semibold tracking-wider px-2 py-0.5 rounded-full z-10 shadow-md">
          {count}
        </div>
      )}

      <Handle
        type="source"
        position={Position.Right}
        className="w-2.5 h-2.5 !bg-primary border-none"
      />

      <div className="p-1 flex flex-col items-center justify-center h-full w-full relative">
        {displayIcon && iconUrl && (
          <Avatar
            size="sm"
            radius="md"
            src={iconUrl}
            className="bg-transparent absolute left-1 top-1/2 -translate-y-1/2 w-6 h-6 opacity-80"
          />
        )}

        <div className="flex-1 w-full flex flex-col justify-center items-center text-center px-4">
          <div
            className="font-semibold text-[16px] truncate text-foreground w-full max-w-[200px]"
            title={detail || name}
          >
            {name}
          </div>
          <div className="flex gap-4 mt-1.5 justify-center w-full">
            <span
              className="text-[11px] font-medium tracking-wide tabular-nums"
              style={{ color: 'var(--rt-traffic-up, #0ea5e9)' }}
            >
              ↓ {formatBytes(downloadSpeed)}/s
            </span>
            <span
              className="text-[11px] font-medium tracking-wide tabular-nums"
              style={{ color: 'var(--rt-traffic-down, #c084fc)' }}
            >
              ↑ {formatBytes(uploadSpeed)}/s
            </span>
          </div>
        </div>
      </div>
    </Card>
  )
})

export const RuleNode = memo(function RuleNode({ data }: NodeProps) {
  const { name, detail } = data as NamedNodeData
  const theme = getThemeClasses(name, '#8b5cf6')
  const color = theme.hex

  return (
    <Card
      className={`w-[180px] h-[56px] ${TOPOLOGY_NODE_SURFACE} ${theme.shadow} relative px-3 py-2 outline-none border ${theme.ring} transition-[background-color,border-color,box-shadow] motion-reduce:transition-none`}
      radius="md"
    >
      <Handle
        type="target"
        position={Position.Left}
        className="w-2.5 h-2.5 border-none"
        style={{ background: color }}
      />
      <Handle
        type="source"
        position={Position.Right}
        className="w-2.5 h-2.5 border-none"
        style={{ background: color }}
      />

      <div className="flex items-center justify-center h-full">
        <div
          className={`font-semibold text-[16px] ${theme.text} truncate max-w-full`}
          title={[detail, name].filter(Boolean).join(': ')}
        >
          {name}
        </div>
      </div>
    </Card>
  )
})

export const GroupNode = memo(function GroupNode({ data }: NodeProps) {
  const { name } = data as NamedNodeData
  const theme = getThemeClasses(name, '#3b82f6')
  const color = theme.hex

  return (
    <Card
      className={`w-[180px] h-[56px] ${TOPOLOGY_NODE_SURFACE} ${theme.shadow} relative px-3 py-2 outline-none border ${theme.ring} transition-[background-color,border-color,box-shadow] motion-reduce:transition-none`}
      radius="md"
    >
      <Handle
        type="target"
        position={Position.Left}
        className="w-2.5 h-2.5 border-none"
        style={{ background: color }}
      />
      <Handle
        type="source"
        position={Position.Right}
        className="w-2.5 h-2.5 border-none"
        style={{ background: color }}
      />

      <div className="flex items-center justify-center gap-2 h-full">
        <div className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: color }}></div>
        <div
          className={`font-semibold text-[16px] ${theme.text} truncate max-w-[120px]`}
          title={name}
        >
          {name}
        </div>
      </div>
    </Card>
  )
})

export const ExitNode = memo(function ExitNode({ data }: NodeProps) {
  const { name, uploadSpeed = 0, downloadSpeed = 0, policyGroups } = data as ExitNodeData
  const color = '#10b981' // Emerald-500

  let groupText = name === 'DIRECT' || name.startsWith('REJECT') ? name : 'PROXY'
  if (policyGroups && policyGroups.length > 0) {
    groupText = Array.from(policyGroups).join(' + ')
  }

  return (
    <div className="relative pt-4">
      <Handle
        type="target"
        position={Position.Left}
        className="w-3 h-3 border-none"
        style={{ background: color }}
      />

      <div
        className="absolute top-0 left-1/2 transform -translate-x-1/2 bg-emerald-500 dark:bg-emerald-600/90 border border-emerald-300/25 text-white text-[11px] font-semibold px-3 py-0.5 rounded-full z-10 shadow-[0_4px_12px_rgba(16,185,129,0.22)] tracking-[0.1em] truncate max-w-[200px]"
        title={groupText}
      >
        {groupText}
      </div>

      <Card
        className={`w-[230px] h-[76px] ${TOPOLOGY_NODE_SURFACE} shadow-[0_6px_20px_rgba(16,185,129,0.16)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_8px_24px_rgba(0,0,0,0.48)] border border-emerald-500/60 dark:border-emerald-400/35 relative overflow-visible rounded-full p-2 transition-[background-color,border-color,box-shadow] motion-reduce:transition-none`}
        radius="lg"
      >
        <div className="py-2 px-4 flex flex-col gap-1.5 items-center justify-center h-full">
          <div className="font-bold text-[17px] flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
            <div className="w-3 h-3 rounded-full bg-emerald-500 motion-safe:animate-pulse border border-white/50"></div>
            <span className="truncate max-w-[170px]" title={name}>
              {name}
            </span>
          </div>
          <div className="flex gap-4 mt-0.5">
            <span className="text-[11px] font-medium tracking-wide tabular-nums text-emerald-600 dark:text-emerald-300 opacity-80">
              ↓ {formatBytes(downloadSpeed || 0)}/s
            </span>
            <span className="text-[11px] font-medium tracking-wide tabular-nums text-emerald-600 dark:text-emerald-300 opacity-80">
              ↑ {formatBytes(uploadSpeed || 0)}/s
            </span>
          </div>
        </div>
      </Card>
    </div>
  )
})

export const nodeTypes = {
  source: SourceNode,
  rule: RuleNode,
  chain: GroupNode,
  exit: ExitNode
}
