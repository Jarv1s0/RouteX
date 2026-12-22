import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { APP_MONO_FONT_FAMILY, APP_SANS_FONT_FAMILY, EDITOR_MONO_FONT_FAMILY } from './fonts'

const currentDir = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(currentDir, '../../../..')

function readRepoFile(relativePath: string): string {
  return fs.readFileSync(path.join(repoRoot, relativePath), 'utf8')
}

function normalizeCssList(value: string): string {
  return value
    .replace(/\s+/g, ' ')
    .replace(/\s*,\s*/g, ', ')
    .trim()
}

function extractCssVar(css: string, variableName: string): string {
  const escaped = variableName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = css.match(new RegExp(`${escaped}:\\s*([\\s\\S]*?);`))
  if (!match) {
    throw new Error(`Missing CSS variable ${variableName}`)
  }
  return normalizeCssList(match[1])
}

describe('font consistency', () => {
  const fontsCss = readRepoFile('src/renderer/src/assets/fonts.css')
  const mainCss = readRepoFile('src/renderer/src/assets/main.css')
  const traymenuCss = readRepoFile('src/renderer/src/assets/traymenu.css')
  const floatingCss = readRepoFile('src/renderer/src/assets/floating.css')
  const indexHtml = readRepoFile('src/tauri-web/index.html')

  it('keeps CSS variables and TypeScript font constants aligned', () => {
    expect(extractCssVar(fontsCss, '--font-sans')).toBe(normalizeCssList(APP_SANS_FONT_FAMILY))

    const monoBase = extractCssVar(fontsCss, '--font-mono-base')
    const monoFromCss = normalizeCssList(
      extractCssVar(fontsCss, '--font-mono').replace('var(--font-mono-base)', monoBase)
    )
    expect(monoFromCss).toBe(normalizeCssList(APP_MONO_FONT_FAMILY))

    const indexFontMatch = indexHtml.match(/:root\s*\{[\s\S]*?font-family:\s*([\s\S]*?);/)
    expect(indexFontMatch).not.toBeNull()
    expect(normalizeCssList(indexFontMatch?.[1] || '')).toBe(normalizeCssList(APP_SANS_FONT_FAMILY))
  })

  it('places CJK sans-serif fallbacks before generic monospace and Courier New', () => {
    for (const stack of [APP_MONO_FONT_FAMILY, EDITOR_MONO_FONT_FAMILY]) {
      const tokens = stack.split(',').map((token) => token.trim())
      const pingFangIndex = tokens.indexOf("'PingFang SC'")
      const yaHeiIndex = tokens.indexOf("'Microsoft YaHei UI'")
      const notoIndex = tokens.indexOf("'Noto Sans Mono CJK SC'")
      const courierIndex = tokens.indexOf("'Courier New'")
      const genericMonoIndex = tokens.indexOf('monospace')

      expect(pingFangIndex).toBeGreaterThan(-1)
      expect(yaHeiIndex).toBeGreaterThan(-1)
      expect(notoIndex).toBeGreaterThan(-1)
      expect(courierIndex).toBeGreaterThan(pingFangIndex)
      expect(courierIndex).toBeGreaterThan(yaHeiIndex)
      expect(courierIndex).toBeGreaterThan(notoIndex)
      expect(genericMonoIndex).toBeGreaterThan(courierIndex)
    }
  })

  it('removes disconnected legacy font declarations across entries', () => {
    for (const content of [fontsCss, mainCss, traymenuCss, floatingCss, indexHtml]) {
      expect(content).not.toContain('Inter Variable')
      expect(content).not.toContain("'Inter'")
      expect(content).not.toContain('inter.css')
      expect(content).not.toContain('SF Pro Rounded')
      expect(content).not.toContain('Segoe UI Variable Display')
    }

    expect(mainCss).toContain("@import './fonts.css';")
    expect(traymenuCss).toContain("@import './fonts.css';")
    expect(floatingCss).toContain("@import './fonts.css';")
    expect(mainCss).toMatch(/\.font-data-numeric\s*\{[\s\S]*?font-family:\s*var\(--font-sans\)/)
  })

  it('keeps twemoji before system emoji fonts in flag-emoji mono rule', () => {
    const flagMonoRule = mainCss.match(/\.font-mono\.flag-emoji\s*\{([\s\S]*?)\}/)
    expect(flagMonoRule).not.toBeNull()
    const declaration = flagMonoRule?.[1] || ''
    expect(declaration).toContain('var(--font-mono-base)')
    expect(declaration.indexOf("'twemoji'")).toBeLessThan(declaration.indexOf("'Segoe UI Emoji'"))
    expect(declaration.indexOf("'twemoji'")).toBeLessThan(declaration.indexOf('monospace'))
  })

  it('scopes antialiased smoothing to darwin and aligns non-darwin medium weight to 400', () => {
    expect(fontsCss).toContain("html[data-platform='darwin']")
    expect(fontsCss).toContain("html:not([data-platform='darwin']) .antialiased")
    expect(fontsCss).toMatch(
      /html:not\(\[data-platform='darwin'\]\)\s*\{[^}]*--font-weight-medium:\s*400;/s
    )
  })
})
