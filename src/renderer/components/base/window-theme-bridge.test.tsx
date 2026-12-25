// @vitest-environment jsdom
import React from 'react'
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { WindowThemeBridge } from './window-theme-bridge'

const mocks = vi.hoisted(() => ({
  setTheme: vi.fn(),
  setNativeTheme: vi.fn().mockResolvedValue(undefined),
  applyTheme: vi.fn().mockResolvedValue(undefined),
  applyReduceTransparencyClass: vi.fn()
}))

vi.mock('next-themes', () => ({
  useTheme: () => ({ setTheme: mocks.setTheme })
}))

vi.mock('@renderer/hooks/use-app-config', () => ({
  useAppConfig: () => ({
    appConfig: {
      appTheme: 'light',
      customTheme: 'default.css',
      reduceTransparency: false
    }
  })
}))

vi.mock('@renderer/api/app', () => ({
  setNativeTheme: mocks.setNativeTheme
}))

vi.mock('@renderer/api/theme', () => ({
  applyTheme: mocks.applyTheme,
  applyReduceTransparencyClass: mocks.applyReduceTransparencyClass
}))

vi.mock('@renderer/utils/init', () => ({
  platform: 'win32'
}))

afterEach(() => {
  cleanup()
  delete document.documentElement.dataset.platform
  vi.clearAllMocks()
})

describe('WindowThemeBridge', () => {
  it('writes current platform to documentElement dataset for platform-specific font rules', () => {
    render(<WindowThemeBridge />)
    expect(document.documentElement.dataset.platform).toBe('win32')
  })
})
