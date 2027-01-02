import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  getBoundedDelayChipClassName,
  getBoundedDelayColor,
  getDelayColorClass
} from '../utils/delay-color'
import { getProxyChipClassName, NEUTRAL_CHIP_CLASSNAME } from '../utils/proxy-colors'

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url))
const RENDERER_SRC_DIR = path.resolve(CURRENT_DIR, '..')
const REPO_ROOT = path.resolve(RENDERER_SRC_DIR, '../..')

const FORBIDDEN_CLASS_RULES: Array<{ name: string; pattern: RegExp }> = [
  {
    name: 'HeroUI 暗色双重反转文本类名',
    pattern: /(?<![-\w])dark:text-(?:default-(?:100|300|400)|foreground-(?:300|400))(?![-\w])/g
  },
  {
    name: '硬编码 Tailwind gray 文本类名',
    pattern: /(?<![-\w])text-gray-\d+(?![-\w])/g
  },
  {
    name: '中低对比度 default/foreground 文本色阶',
    pattern: /(?<![-\w])text-(?:default|foreground)-(?:300|400|500)(?![-\w])/g
  },
  {
    name: '未定义的自定义滚动条类名 custom-scrollbar',
    pattern: /(?<![-\w])custom-scrollbar(?![-\w])/g
  },
  {
    name: '未定义的 HeroUI 过渡类名 animate-appearance-in',
    pattern: /(?<![-\w])animate-appearance-in(?![-\w])/g
  },
  {
    name: '非规范二级弹窗圆角 rounded-[18px]',
    pattern: /(?<![-\w])rounded-\[18px\](?![-\w])/g
  }
]

function collectRendererSourceFiles(dir: string): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true })
  const files: string[] = []

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      files.push(...collectRendererSourceFiles(fullPath))
      continue
    }

    if (
      /\.(ts|tsx|css)$/.test(entry.name) &&
      !entry.name.includes('.test.') &&
      !entry.name.endsWith('.d.ts')
    ) {
      files.push(fullPath)
    }
  }

  return files
}

describe('UI contrast guard', () => {
  it('forbids low-contrast or double-inverted text classes in renderer sources', () => {
    const sourceFiles = collectRendererSourceFiles(RENDERER_SRC_DIR)
    const violations: string[] = []

    for (const filePath of sourceFiles) {
      const content = fs.readFileSync(filePath, 'utf8')
      const lines = content.split(/\r?\n/)

      lines.forEach((line, index) => {
        for (const rule of FORBIDDEN_CLASS_RULES) {
          rule.pattern.lastIndex = 0
          const match = rule.pattern.exec(line)
          if (match) {
            const relPath = path.relative(REPO_ROOT, filePath).replace(/\\/g, '/')
            violations.push(`${relPath}:${index + 1} [${rule.name}] -> ${match[0]}`)
          }
        }
      })
    }

    expect(violations).toEqual([])
  })

  it('forbids react-icons imports in renderer sources', () => {
    const sourceFiles = collectRendererSourceFiles(RENDERER_SRC_DIR).filter((filePath) =>
      /\.(ts|tsx)$/.test(filePath)
    )
    const pattern = /from\s+['"]react-icons(?:\/[^'"]+)?['"]/g
    const violations: string[] = []

    for (const filePath of sourceFiles) {
      const content = fs.readFileSync(filePath, 'utf8')
      const lines = content.split(/\r?\n/)

      lines.forEach((line, index) => {
        pattern.lastIndex = 0
        const match = pattern.exec(line)
        if (match) {
          const relPath = path.relative(REPO_ROOT, filePath).replace(/\\/g, '/')
          violations.push(`${relPath}:${index + 1} -> ${match[0]}`)
        }
      })
    }

    expect(violations).toEqual([])
  })

  it('keeps default.css and theme-tokens.css aligned on foreground fallback variables', () => {
    const mainCss = fs.readFileSync(path.join(RENDERER_SRC_DIR, 'assets/main.css'), 'utf8')
    const traymenuCss = fs.readFileSync(
      path.join(RENDERER_SRC_DIR, 'assets/traymenu.css'),
      'utf8'
    )
    const themeTokensCss = fs.readFileSync(
      path.join(RENDERER_SRC_DIR, 'assets/theme-tokens.css'),
      'utf8'
    )
    const defaultCss = fs.readFileSync(
      path.join(REPO_ROOT, 'src-tauri/src/desktop/foundation/default.css'),
      'utf8'
    )

    expect(mainCss).toContain("@import './theme-tokens.css';")
    expect(traymenuCss).toContain("@import './theme-tokens.css';")

    for (const token of [
      '--heroui-foreground-400: 240 5% 44%;',
      '--heroui-foreground-500: 240 5% 34%;',
      '--heroui-foreground-600: 240 6% 24%;',
      '--heroui-foreground-400: 220 8% 66%;',
      '--heroui-foreground-500: 220 10% 76%;',
      '--heroui-foreground-600: 215 12% 85%;'
    ]) {
      expect(themeTokensCss).toContain(token)
      expect(defaultCss).toContain(token)
    }
  })

  it('keeps six-pixel Chromium scrollbars from being overridden by standard scrollbar properties', () => {
    const mainCss = fs.readFileSync(path.join(RENDERER_SRC_DIR, 'assets/main.css'), 'utf8')

    expect(mainCss).toMatch(/\*\s*\{[^}]*scrollbar-width:\s*auto;[^}]*scrollbar-color:\s*auto;/s)
    expect(mainCss).toContain('@supports not selector(::-webkit-scrollbar)')
    expect(mainCss).toMatch(/\*::-webkit-scrollbar\s*\{[^}]*width:\s*6px;[^}]*height:\s*6px;/s)
  })

  it('applies explicit high-contrast neutral styling to DIRECT and unknown delay chips', () => {
    expect(getProxyChipClassName('DIRECT')).toBe(NEUTRAL_CHIP_CLASSNAME)
    expect(getProxyChipClassName('REJECT')).toBe('')
    expect(getProxyChipClassName('Proxy')).toBe('')

    expect(getBoundedDelayChipClassName(undefined, 150, 300)).toBe(NEUTRAL_CHIP_CLASSNAME)
    expect(getBoundedDelayChipClassName(-1, 150, 300)).toBe(NEUTRAL_CHIP_CLASSNAME)
    expect(getBoundedDelayChipClassName(120, 150, 300)).toBe('')
    expect(getBoundedDelayColor(200, 200, 500)).toBe('warning')
    expect(getDelayColorClass(200, { good: 200, fair: 500 })).toBe('text-warning')
  })

  it('scopes twemoji unicode-range to flag glyphs so CJK text does not trigger font fallback', () => {
    const mainCss = fs.readFileSync(path.join(RENDERER_SRC_DIR, 'assets/main.css'), 'utf8')

    expect(mainCss).toContain('unicode-range: U+1F1E6-1F1FF, U+1F3F4, U+200D, U+2620, U+FE0F, U+E0061-E007F;')
    expect(mainCss).not.toContain('unicode-range: U+0080-10FFFF;')
  })
})
