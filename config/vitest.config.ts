import { dirname, resolve } from 'path'
import { fileURLToPath } from 'url'
import { defineConfig } from 'vitest/config'
import { mihomoSchemaPlugin } from '../scripts/mihomo-schema-plugin.ts'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)
const repoRoot = resolve(__dirname, '..')

export default defineConfig({
  root: repoRoot,
  plugins: [mihomoSchemaPlugin()],
  define: {
    __ROUTEX_AUTO_BUILD__: JSON.stringify(false),
    __ROUTEX_BUILD_VARIANT__: JSON.stringify('test'),
    __ROUTEX_HOST__: JSON.stringify('tauri'),
    __ROUTEX_PLATFORM__: JSON.stringify(process.platform)
  },
  resolve: {
    alias: {
      '@renderer': resolve(repoRoot, 'src/renderer'),
      '@shared': resolve(repoRoot, 'src/shared')
    }
  }
})
