import { dirname, resolve } from 'path'
import { fileURLToPath } from 'url'
import { defineConfig, type Rolldown } from 'vite'
import react from '@vitejs/plugin-react'
import { mihomoSchemaPlugin } from '../scripts/mihomo-schema-plugin.ts'
import tailwindcss from '@tailwindcss/vite'
import { DEV_RENDERER_META_CSP, PROD_RENDERER_META_CSP } from '../src/shared/csp.ts'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)
const repoRoot = resolve(__dirname, '..')

const tauriBuildVariant =
  process.env.ROUTEX_TAURI_BUILD_VARIANT ||
  (process.env.ROUTEX_AUTO_BUILD === 'true'
    ? 'autobuild'
    : process.env.NODE_ENV === 'development'
      ? 'dev'
      : 'release')

const routexBuildCommit = (process.env.ROUTEX_BUILD_COMMIT || '').trim()
const routexBuildNumber = (process.env.ROUTEX_BUILD_NUMBER || '').trim()

const routexBuildDefines = {
  __ROUTEX_AUTO_BUILD__: JSON.stringify(process.env.ROUTEX_AUTO_BUILD === 'true'),
  __ROUTEX_BUILD_COMMIT__: JSON.stringify(routexBuildCommit),
  __ROUTEX_BUILD_NUMBER__: JSON.stringify(routexBuildNumber),
  __ROUTEX_BUILD_VARIANT__: JSON.stringify(tauriBuildVariant),
  __ROUTEX_HOST__: JSON.stringify('tauri'),
  __ROUTEX_PLATFORM__: JSON.stringify(process.platform)
}

const rendererCsp =
  process.env.NODE_ENV === 'development' ? DEV_RENDERER_META_CSP : PROD_RENDERER_META_CSP

const manualChunkRules: Array<[string, string[]]> = [
  [
    'vendor-react',
    [
      '/node_modules/react/',
      '/node_modules/react-dom/',
      '/node_modules/scheduler/',
      '/node_modules/next-themes/'
    ]
  ],
  ['vendor-chart', ['/node_modules/echarts/', '/node_modules/zrender/']],
  [
    'vendor-editor',
    ['/node_modules/@codemirror/', '/node_modules/@lezer/', '/node_modules/style-mod/']
  ],
  [
    'vendor-core',
    [
      '/node_modules/react-router-dom/',
      '/node_modules/@remix-run/router/',
      '/node_modules/zustand/',
      '/node_modules/swr/'
    ]
  ],
  ['vendor-icons', ['/node_modules/lucide-react/']],
  [
    'vendor-ui',
    [
      '/node_modules/@heroui/',
      '/node_modules/@react-aria/',
      '/node_modules/@react-stately/',
      '/node_modules/@internationalized/',
      '/node_modules/framer-motion/',
      '/node_modules/motion-dom/',
      '/node_modules/motion-utils/',
      '/node_modules/sonner/'
    ]
  ]
]

function createManualChunks(id: string): string | undefined {
  const normalizedId = id.split('\\').join('/')

  if (normalizedId.includes('vite/preload-helper')) {
    return 'vendor-core'
  }

  if (!normalizedId.includes('/node_modules/')) {
    return undefined
  }

  return manualChunkRules.find(([, packagePaths]) =>
    packagePaths.some((packagePath) => normalizedId.includes(packagePath))
  )?.[0]
}

export default defineConfig(async () => {
  const plugins = [
    mihomoSchemaPlugin(),
    react(),
    tailwindcss(),
    {
      name: 'routex-renderer-csp',
      transformIndexHtml() {
        return [
          {
            tag: 'meta',
            attrs: {
              'http-equiv': 'Content-Security-Policy',
              content: rendererCsp
            },
            injectTo: 'head-prepend'
          }
        ]
      }
    }
  ]

  // rollup-plugin-visualizer 仅导出 ESM，改为按需动态导入以兼容 Vite 默认 bundle 配置加载器
  if (process.env.ANALYZE === 'true') {
    const { visualizer } = await import('rollup-plugin-visualizer')
    plugins.push(
      visualizer({
        filename: 'dist-tauri/stats.html',
        open: true,
        gzipSize: true,
        brotliSize: true
      })
    )
  }

  return {
    worker: { plugins: () => [mihomoSchemaPlugin()] },
    root: resolve(repoRoot, 'src/tauri-web'),
    define: routexBuildDefines,
    plugins,
    resolve: {
      alias: {
        '@renderer': resolve(repoRoot, 'src/renderer'),
        '@shared': resolve(repoRoot, 'src/shared')
      }
    },
    server: {
      host: '127.0.0.1',
      port: 1420,
      strictPort: true,
      fs: {
        allow: [resolve(repoRoot, 'src')]
      }
    },
    preview: {
      host: '127.0.0.1',
      port: 1420,
      strictPort: true
    },
    build: {
      modulePreload: false,
      outDir: resolve(repoRoot, 'dist-tauri'),
      emptyOutDir: true,
      chunkSizeWarningLimit: 1500,
      rollupOptions: {
        onwarn(warning: Rolldown.RollupLog, defaultHandler: Rolldown.LoggingFunction) {
          // This library directive only opts out of React Compiler; bundling runs after compilation.
          if (
            warning.code === 'MODULE_LEVEL_DIRECTIVE' &&
            warning.id?.replaceAll('\\', '/').includes('/react-compiler-runtime/') &&
            warning.message.includes('use no memo')
          ) {
            return
          }
          defaultHandler(warning)
        },
        input: {
          index: resolve(repoRoot, 'src/tauri-web/index.html'),
          floating: resolve(repoRoot, 'src/tauri-web/floating.html'),
          traymenu: resolve(repoRoot, 'src/tauri-web/traymenu.html')
        },
        output: {
          manualChunks: createManualChunks
        }
      }
    }
  }
})
