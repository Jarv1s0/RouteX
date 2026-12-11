const js = require('@eslint/js')
const react = require('eslint-plugin-react')
const tseslint = require('@typescript-eslint/eslint-plugin')
const tsParser = require('@typescript-eslint/parser')
const reactLanguageOptions = react.configs.recommended.languageOptions ?? {}

const legacyIpcRestrictedImportPaths = [
  {
    name: '@renderer/utils/ipc',
    message: '请改为按领域引用对应的 @renderer/api/* 模块。'
  }
]

const legacyIpcRestrictedImportPatterns = [
  {
    group: ['**/utils/ipc', '**/utils/ipc.ts', '@renderer/utils/*-ipc', '**/utils/*-ipc'],
    message: '请改为按领域引用对应的 @renderer/api/* 模块。'
  }
]

const legacyIpcRestrictedSyntax = [
  {
    selector: "ImportExpression[source.type='Literal'][source.value='@renderer/utils/ipc']",
    message: '请改为动态导入对应的 @renderer/api/* 模块。'
  },
  {
    selector:
      "MemberExpression[object.type='MemberExpression'][object.property.name='electron'][property.name='ipcRenderer']",
    message: '请改用 @renderer/utils/ipc-channels 或对应的 @renderer/api/* 封装。'
  }
]

const ipcCoreRestrictedImportPaths = [
  {
    name: '@renderer/utils/ipc-core',
    message: '禁止在 @renderer/api/* 之外直接引入 ipc-core，请封装到对应的 API 模块。'
  },
  {
    name: './ipc-core',
    message: '禁止在 @renderer/api/* 之外直接引入 ipc-core，请封装到对应的 API 模块。'
  }
]

const ipcCoreRestrictedImportPatterns = [
  {
    group: ['**/ipc-core', '**/ipc-core.ts'],
    message: '禁止在 @renderer/api/* 之外直接引入 ipc-core，请封装到对应的 API 模块。'
  }
]

const ipcCoreRestrictedSyntax = [
  {
    selector:
      "ImportExpression[source.type='Literal'][source.value='@renderer/utils/ipc-core']",
    message: '禁止在 @renderer/api/* 之外动态导入 ipc-core，请改用对应的 API 模块。'
  }
]

module.exports = [
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/dist-tauri/**',
      '**/target/**',
      '**/out/**',
      '**/extra/**',
      '**/.tmp-*/**'
    ]
  },

  js.configs.recommended,

  {
    files: ['**/*.{js,jsx,ts,tsx,cjs,mjs,cts,mts}'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: {
        AbortController: 'readonly',
        CustomEvent: 'readonly',
        Event: 'readonly',
        FormData: 'readonly',
        Image: 'readonly',
        MutationObserver: 'readonly',
        Notification: 'readonly',
        URL: 'readonly',
        WebSocket: 'readonly',
        __dirname: 'readonly',
        cancelAnimationFrame: 'readonly',
        clearInterval: 'readonly',
        clearTimeout: 'readonly',
        console: 'readonly',
        crypto: 'readonly',
        document: 'readonly',
        fetch: 'readonly',
        getComputedStyle: 'readonly',
        module: 'readonly',
        navigator: 'readonly',
        performance: 'readonly',
        process: 'readonly',
        queueMicrotask: 'readonly',
        require: 'readonly',
        requestAnimationFrame: 'readonly',
        setImmediate: 'readonly',
        setInterval: 'readonly',
        setTimeout: 'readonly',
        structuredClone: 'readonly',
        window: 'readonly'
      }
    }
  },

  {
    files: ['**/*.{js,jsx,ts,tsx}'],
    plugins: {
      react: react
    },
    rules: {
      ...react.configs.recommended.rules,
      ...react.configs['jsx-runtime'].rules
    },
    settings: {
      react: {
        version: 'detect'
      }
    },
    languageOptions: {
      ...reactLanguageOptions,
      globals: {
        ...(reactLanguageOptions.globals ?? {}),
        AbortController: 'readonly',
        CustomEvent: 'readonly',
        FormData: 'readonly',
        Image: 'readonly',
        MutationObserver: 'readonly',
        Notification: 'readonly',
        URL: 'readonly',
        WebSocket: 'readonly',
        cancelAnimationFrame: 'readonly',
        clearInterval: 'readonly',
        clearTimeout: 'readonly',
        crypto: 'readonly',
        document: 'readonly',
        fetch: 'readonly',
        getComputedStyle: 'readonly',
        navigator: 'readonly',
        performance: 'readonly',
        queueMicrotask: 'readonly',
        requestAnimationFrame: 'readonly',
        setInterval: 'readonly',
        setTimeout: 'readonly',
        structuredClone: 'readonly',
        window: 'readonly'
      }
    }
  },

  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      parser: tsParser,
      parserOptions: {
        ecmaVersion: 'latest',
        sourceType: 'module',
        ecmaFeatures: {
          jsx: true
        }
      }
    },
    plugins: {
      '@typescript-eslint': tseslint
    },
    rules: {
      ...tseslint.configs.recommended.rules,
      'no-undef': 'off'
    }
  },

  {
    files: ['**/*.cjs', '**/*.mjs', '**/tailwind.config.js', '**/postcss.config.js'],
    rules: {
      '@typescript-eslint/no-require-imports': 'off',
      '@typescript-eslint/explicit-function-return-type': 'off'
    }
  },

  {
    files: ['**/*.js'],
    rules: {
      '@typescript-eslint/no-require-imports': 'off',
      '@typescript-eslint/explicit-function-return-type': 'off'
    }
  },

  {
    files: ['**/*.{ts,tsx}'],
    rules: {
      'react/prop-types': 'off',
      '@typescript-eslint/no-unused-vars': [
        'warn',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_'
        }
      ],
      '@typescript-eslint/explicit-function-return-type': 'off',
      '@typescript-eslint/no-explicit-any': 'warn'
    }
  },

  {
    files: ['**/*.d.ts'],
    rules: {
      '@typescript-eslint/no-empty-object-type': 'off'
    }
  },

  {
    files: ['src/renderer/src/**/*.{ts,tsx}'],
    ignores: [
      'src/renderer/src/api/desktop.ts',
      'src/renderer/src/utils/ipc-core.ts',
      'src/renderer/src/utils/ipc-channels.ts'
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: legacyIpcRestrictedImportPaths,
          patterns: legacyIpcRestrictedImportPatterns
        }
      ],
      'no-restricted-syntax': ['error', ...legacyIpcRestrictedSyntax]
    }
  },

  {
    files: ['src/renderer/src/**/*.{ts,tsx}'],
    ignores: [
      'src/renderer/src/api/**/*.{ts,tsx}',
      'src/renderer/src/utils/ipc-core.ts',
      'src/renderer/src/utils/ipc-channels.ts',
      'src/renderer/src/utils/install-global-alert.ts',
      'src/renderer/src/**/*.test.{ts,tsx}'
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [...legacyIpcRestrictedImportPaths, ...ipcCoreRestrictedImportPaths],
          patterns: [...legacyIpcRestrictedImportPatterns, ...ipcCoreRestrictedImportPatterns]
        }
      ],
      'no-restricted-syntax': [
        'error',
        ...legacyIpcRestrictedSyntax,
        ...ipcCoreRestrictedSyntax
      ]
    }
  },

  {
    files: ['src/renderer/src/api/**/*.{ts,tsx}'],
    ignores: [
      'src/renderer/src/api/desktop.ts',
      'src/renderer/src/api/**/*.test.{ts,tsx}'
    ],
    rules: {
      'no-restricted-syntax': [
        'error',
        ...legacyIpcRestrictedSyntax,
        {
          selector: "CallExpression[callee.name='invokeSafe']",
          message: 'API 模块请统一使用类型安全的 invokeTyped。'
        },
        {
          selector: "CallExpression[callee.name='invokeRaw']",
          message: 'API 模块请统一使用类型安全的 invokeRawTyped。'
        }
      ]
    }
  }
]
