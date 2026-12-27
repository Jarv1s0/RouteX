// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import {
  applyReduceTransparencyClass,
  applyTheme,
  extractImportedThemeName,
  upsertTauriThemeStyle,
  writeTheme
} from './theme'

const mocks = vi.hoisted(() => ({
  invokeTyped: vi.fn()
}))

vi.mock('@renderer/utils/ipc-core', () => ({
  C: {
    resolveThemes: 'resolveThemes',
    fetchThemes: 'fetchThemes',
    readTextFile: 'readTextFile',
    readTheme: 'readTheme',
    writeTheme: 'writeTheme'
  },
  invokeTyped: mocks.invokeTyped
}))

afterEach(() => {
  vi.clearAllMocks()
  document.head.innerHTML = ''
  delete document.documentElement.dataset['routexTheme']
  document.documentElement.classList.remove('reduce-transparency')
})

it('decodes virtual file theme names and preserves local filenames containing %', () => {
  expect(extractImportedThemeName('tauri-file:///id-1/dark%20theme.css')).toBe('dark theme.css')
  expect(extractImportedThemeName('C:\\Users\\demo\\100%_clean.css')).toBe('100%_clean.css')
  expect(extractImportedThemeName('tauri-file:///id-2/%E0%A4%A.css')).toBe('%E0%A4%A.css')
})

it('skips redundant style textContent writes for identical CSS and applies edited CSS immediately', () => {
  const initialCss = ':root { --accent: #111; }'
  upsertTauriThemeStyle(initialCss)

  const styleEl = document.getElementById('routex-tauri-theme-style')
  expect(styleEl).toBeInstanceOf(HTMLStyleElement)
  expect(styleEl?.textContent).toBe(initialCss)

  const textDescriptor = Object.getOwnPropertyDescriptor(Node.prototype, 'textContent')!
  const setCalls: string[] = []
  Object.defineProperty(styleEl!, 'textContent', {
    configurable: true,
    get() {
      return textDescriptor.get!.call(this)
    },
    set(value: string) {
      setCalls.push(value)
      textDescriptor.set!.call(this, value)
    }
  })

  upsertTauriThemeStyle(initialCss)
  expect(setCalls).toEqual([])

  const updatedCss = ':root { --accent: #222; }'
  upsertTauriThemeStyle(updatedCss)
  expect(setCalls).toEqual([updatedCss])
  expect(styleEl?.textContent).toBe(updatedCss)

  upsertTauriThemeStyle('   ')
  expect(document.getElementById('routex-tauri-theme-style')).toBeNull()
})

it('toggles reduce-transparency root class reliably across windows', () => {
  expect(document.documentElement.classList.contains('reduce-transparency')).toBe(false)

  applyReduceTransparencyClass(true)
  expect(document.documentElement.classList.contains('reduce-transparency')).toBe(true)

  applyReduceTransparencyClass(false)
  expect(document.documentElement.classList.contains('reduce-transparency')).toBe(false)

  applyReduceTransparencyClass(undefined)
  expect(document.documentElement.classList.contains('reduce-transparency')).toBe(false)
})

it('deduplicates repeated and concurrent applyTheme calls and invalidates on writeTheme', async () => {
  let resolveCss!: (css: string) => void
  mocks.invokeTyped.mockImplementationOnce(
    () =>
      new Promise<string>((resolve) => {
        resolveCss = resolve
      })
  )

  const first = applyTheme('default.css')
  const concurrent = applyTheme('default.css')
  expect(mocks.invokeTyped).toHaveBeenCalledTimes(1)

  resolveCss(':root { --a: 1; }')
  await Promise.all([first, concurrent])
  expect(document.getElementById('routex-tauri-theme-style')?.textContent).toBe(':root { --a: 1; }')

  // Repeated apply for the same active theme skips IPC.
  await applyTheme('default.css')
  expect(mocks.invokeTyped).toHaveBeenCalledTimes(1)

  // Writing the active theme invalidates the cache so the next apply re-reads CSS.
  mocks.invokeTyped.mockResolvedValueOnce(undefined)
  await writeTheme('default.css', ':root { --a: 2; }')
  mocks.invokeTyped.mockResolvedValueOnce(':root { --a: 2; }')
  await applyTheme('default.css')
  expect(mocks.invokeTyped).toHaveBeenCalledTimes(3)
  expect(document.getElementById('routex-tauri-theme-style')?.textContent).toBe(':root { --a: 2; }')
})
