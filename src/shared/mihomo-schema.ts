import rawSchema from 'meta-json-schema/schemas/meta-json-schema.json' with { type: 'json' }
import schemaPackage from 'meta-json-schema/package.json' with { type: 'json' }

const schemaVersion = schemaPackage.version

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

export const mihomoSchema: MihomoSchema = rawSchema as unknown as MihomoSchema
export const MIHOMO_SCHEMA_VERSION = schemaVersion
