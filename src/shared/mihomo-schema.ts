import rawSchema from 'meta-json-schema/schemas/meta-json-schema.json'
import { version as schemaVersion } from 'meta-json-schema/package.json'

export interface MihomoSchema {
  $ref?: string
  type?: string | string[]
  title?: string
  description?: string
  markdownDescription?: string
  deprecationMessage?: string
  doNotSuggest?: boolean
  enum?: unknown[]
  const?: unknown
  default?: unknown
  minimum?: number
  maximum?: number
  definitions?: Record<string, MihomoSchema>
  properties?: Record<string, MihomoSchema>
  patternProperties?: Record<string, MihomoSchema>
  additionalProperties?: boolean | MihomoSchema
  items?: MihomoSchema
  allOf?: MihomoSchema[]
  anyOf?: MihomoSchema[]
  oneOf?: MihomoSchema[]
  if?: MihomoSchema
  then?: MihomoSchema
  else?: MihomoSchema
  required?: string[]
}

// Keep editor completion and the compiled validator on the same schema while
// meta-json-schema has not yet published the v1.19.35 additions.
// Shallow-clone only the patched branches to avoid deep-cloning the ~450 KB schema at startup.
const baseSchema = rawSchema as unknown as MihomoSchema
const baseDefinitions = baseSchema.definitions!
const baseProxies = baseDefinitions.proxies.definitions!
const baseSnellAllOf = baseProxies.snell.allOf!
const baseGostAllOf = baseProxies['gost-relay'].allOf!
const baseVlessDefs = baseProxies.vless.definitions!

const receiveWindow: MihomoSchema = {
  type: 'integer',
  minimum: 0,
  maximum: 2147483647,
  title: 'HTTP/2 每流接收窗口（字节）',
  description:
    '仅用于 HTTP/2；0 使用库默认值。较大的窗口可能提升高延迟下载速度，但增加内存和负载延迟。需要 Mihomo v1.19.35。',
  default: 0
}

export const mihomoSchema: MihomoSchema = {
  ...baseSchema,
  definitions: {
    ...baseDefinitions,
    dns: {
      ...baseDefinitions.dns,
      properties: {
        ...baseDefinitions.dns.properties,
        'fake-ip-disable-mapping': {
          type: 'boolean',
          title: '禁用 Fake-IP 模式下的真实 IP 域名映射',
          description:
            '仅在 fake-ip 模式下禁用 redir-host 映射；默认 false，保留现有行为。需要 Mihomo v1.19.35。',
          default: false
        }
      }
    },
    proxies: {
      ...baseDefinitions.proxies,
      definitions: {
        ...baseProxies,
        snell: {
          ...baseProxies.snell,
          allOf: [
            baseSnellAllOf[0],
            {
              ...baseSnellAllOf[1],
              properties: {
                ...baseSnellAllOf[1].properties,
                version: { ...baseSnellAllOf[1].properties!.version, enum: [1, 2, 3, 4, 5, 6] },
                userkey: {
                  type: 'string',
                  title: 'Snell 用户标识',
                  description:
                    '可选，仅支持 Snell v6，作为 ClientID 发送；最多 255 字节。需要 Mihomo v1.19.35。'
                }
              }
            },
            ...baseSnellAllOf.slice(2)
          ]
        },
        'gost-relay': {
          ...baseProxies['gost-relay'],
          allOf: [
            baseGostAllOf[0],
            {
              ...baseGostAllOf[1],
              properties: {
                ...baseGostAllOf[1].properties,
                ws: {
                  type: 'boolean',
                  title: 'GOST WebSocket 传输',
                  description: '可与 tls、mux 组合使用。需要 Mihomo v1.19.35。',
                  default: false
                },
                'ws-opts': {
                  type: 'object',
                  title: 'GOST WebSocket 配置',
                  properties: {
                    path: { type: 'string', title: 'WebSocket 路径', default: '/ws' },
                    headers: {
                      type: 'object',
                      title: 'WebSocket 请求头',
                      additionalProperties: { type: 'string' }
                    }
                  }
                }
              }
            },
            ...baseGostAllOf.slice(2)
          ]
        },
        vless: {
          ...baseProxies.vless,
          definitions: {
            ...baseVlessDefs,
            'xhttp-opts': {
              ...baseVlessDefs['xhttp-opts'],
              properties: {
                ...baseVlessDefs['xhttp-opts'].properties,
                'max-receive-buffer-per-stream': receiveWindow
              }
            },
            'download-settings': {
              ...baseVlessDefs['download-settings'],
              properties: {
                ...baseVlessDefs['download-settings'].properties,
                'max-receive-buffer-per-stream': {
                  ...receiveWindow,
                  description:
                    '省略时继承 xhttp-opts 的接收窗口；显式设为 0 恢复 HTTP/2 库默认值。需要 Mihomo v1.19.35。'
                }
              }
            }
          }
        }
      }
    }
  }
}
export const MIHOMO_SCHEMA_VERSION = `${schemaVersion} + RouteX v1.19.35`
