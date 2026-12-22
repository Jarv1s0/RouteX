import Ajv from 'ajv'
import standaloneCode from 'ajv/dist/standalone/index.js'
import type { Plugin } from 'vite'
import { mihomoSchema } from '../src/shared/mihomo-schema'

let compiled: string | undefined

const DISPLAY_ONLY_SCHEMA_KEYS = new Set([
  'title',
  'description',
  'markdownDescription',
  'deprecationMessage',
  'doNotSuggest',
  'default',
  'examples',
  '$comment'
])

const SCHEMA_MAP_KEYS = new Set([
  'properties',
  'definitions',
  'patternProperties',
  'dependentSchemas',
  '$defs'
])

const LITERAL_SCHEMA_KEYS = new Set(['enum', 'const', 'required'])

export function stripSchemaMetadata(node: unknown): unknown {
  if (Array.isArray(node)) {
    return node.map(stripSchemaMetadata)
  }
  if (!node || typeof node !== 'object') {
    return node
  }

  const result: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
    if (DISPLAY_ONLY_SCHEMA_KEYS.has(key)) {
      continue
    }
    if (SCHEMA_MAP_KEYS.has(key)) {
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        const mapped: Record<string, unknown> = {}
        for (const [entryKey, entryValue] of Object.entries(value as Record<string, unknown>)) {
          mapped[entryKey] = stripSchemaMetadata(entryValue)
        }
        result[key] = mapped
      } else {
        result[key] = value
      }
      continue
    }
    if (key === 'dependencies' && value && typeof value === 'object' && !Array.isArray(value)) {
      const mapped: Record<string, unknown> = {}
      for (const [entryKey, entryValue] of Object.entries(value as Record<string, unknown>)) {
        mapped[entryKey] = Array.isArray(entryValue) ? entryValue : stripSchemaMetadata(entryValue)
      }
      result[key] = mapped
      continue
    }
    if (LITERAL_SCHEMA_KEYS.has(key)) {
      result[key] = value
      continue
    }
    result[key] = stripSchemaMetadata(value)
  }
  return result
}

// Compile at build/test time: the production CSP deliberately forbids unsafe-eval.
export function mihomoSchemaPlugin(): Plugin {
  return {
    name: 'routex-mihomo-schema',
    resolveId(id) {
      if (id === 'virtual:mihomo-validator') return '\0' + id
    },
    load(id) {
      if (id !== '\0virtual:mihomo-validator') return
      if (!compiled) {
        const validationSchema = stripSchemaMetadata(mihomoSchema) as Record<string, unknown>
        const ajv = new Ajv({
          strict: false,
          validateFormats: false,
          allErrors: true,
          messages: false,
          inlineRefs: false,
          code: { source: true, esm: true }
        })
        compiled = standaloneCode(ajv, ajv.compile(validationSchema)).replace(
          /const (\w+) = require\("([^"]+)"\)\.default;/g,
          'import $1 from "$2.js";'
        )
      }
      return compiled
    }
  }
}
