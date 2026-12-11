import { C, invokeTyped } from '@renderer/utils/ipc-core'
import { isTauriVirtualFile, readTauriVirtualFile } from '@renderer/api/desktop'
import type { ThemeEntry } from '../../../shared/ipc-contract'

export async function resolveThemes(): Promise<ThemeEntry[]> {
  return invokeTyped(C.resolveThemes)
}

export async function fetchThemes(): Promise<void> {
  return invokeTyped(C.fetchThemes)
}

export function extractImportedThemeName(file: string): string {
  const baseName = file.split(/[\\/]/).pop() || 'Imported.css'
  if (!isTauriVirtualFile(file)) {
    return baseName
  }

  try {
    return decodeURIComponent(baseName)
  } catch {
    return baseName
  }
}

export async function importThemes(files: string[]): Promise<void> {
  for (const file of files) {
    const css = isTauriVirtualFile(file)
      ? await readTauriVirtualFile(file)
      : await invokeTyped(C.readTextFile, file)
    const name = extractImportedThemeName(file)
    await writeTheme(name, css || '')
  }
}

export async function readTheme(theme: string): Promise<string> {
  return invokeTyped(C.readTheme, theme)
}

export async function writeTheme(theme: string, css: string): Promise<void> {
  return invokeTyped(C.writeTheme, theme, css)
}

const TAURI_THEME_STYLE_ID = 'routex-tauri-theme-style'
const REDUCE_TRANSPARENCY_CLASS = 'reduce-transparency'

export function applyReduceTransparencyClass(enabled?: boolean): void {
  document.documentElement.classList.toggle(REDUCE_TRANSPARENCY_CLASS, Boolean(enabled))
}

export function upsertTauriThemeStyle(css: string): void {
  const existing = document.getElementById(TAURI_THEME_STYLE_ID)

  if (!css.trim()) {
    existing?.remove()
    return
  }

  if (existing && existing.textContent === css) {
    return
  }

  const style = existing ?? document.createElement('style')
  style.id = TAURI_THEME_STYLE_ID
  style.textContent = css

  if (!existing) {
    document.head.appendChild(style)
  }
}

export async function applyTheme(theme: string): Promise<void> {
  if (document.documentElement.dataset['routexTheme'] !== theme) {
    document.documentElement.dataset['routexTheme'] = theme
  }
  const css = await readTheme(theme)
  upsertTauriThemeStyle(css)
}
