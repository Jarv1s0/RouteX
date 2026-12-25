declare module 'virtual:mihomo-validator' {
  import type { ValidateFunction } from 'ajv'
  const validate: ValidateFunction
  export default validate
}

declare module 'virtual:mihomo-editor-schema' {
  import type { MihomoSchema } from '@shared/mihomo-schema'
  export const mihomoSchema: MihomoSchema
  export const MIHOMO_SCHEMA_VERSION: string
}
