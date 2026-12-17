// @vitest-environment jsdom
import React from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import GeoData, { splitGeoUrlForDisplay } from './geo-data'
import type { GeoDataDownloadStatusEvent } from '../../../../shared/ipc'

vi.stubGlobal(
  'ResizeObserver',
  class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
)

const mocks = vi.hoisted(() => ({
  patchControledMihomoConfig: vi.fn(),
  mihomoUpgradeGeoFile: vi.fn(),
  getGeoDataStatus: vi.fn(),
  importGeoDataFile: vi.fn(),
  cancelGeoDataDownload: vi.fn(),
  getFilePath: vi.fn(),
  notifyError: vi.fn(),
  notifySuccess: vi.fn(),
  notifyInfo: vi.fn(),
  geoAutoUpdate: false,
  downloadListener: null as ((payload?: GeoDataDownloadStatusEvent) => void) | null
}))

vi.mock('@renderer/hooks/use-controled-mihomo-config', () => ({
  useControledMihomoConfig: () => ({
    controledMihomoConfig: {
      'geox-url': {
        geoip:
          'https://ghfast.top/https://github.com/MetaCubeX/meta-rules-dat/releases/download/latest/geoip-lite.dat',
        geosite:
          'https://ghfast.top/https://github.com/MetaCubeX/meta-rules-dat/releases/download/latest/geosite.dat',
        mmdb: 'https://ghfast.top/https://github.com/MetaCubeX/meta-rules-dat/releases/download/latest/geoip.metadb',
        asn: 'https://ghfast.top/https://github.com/MetaCubeX/meta-rules-dat/releases/download/latest/GeoLite2-ASN.mmdb'
      },
      'geodata-mode': false,
      'geo-auto-update': mocks.geoAutoUpdate,
      'geo-update-interval': 24
    },
    patchControledMihomoConfig: mocks.patchControledMihomoConfig
  })
}))

vi.mock('@renderer/api/mihomo', () => ({
  mihomoUpgradeGeoFile: mocks.mihomoUpgradeGeoFile,
  getGeoDataStatus: mocks.getGeoDataStatus,
  importGeoDataFile: mocks.importGeoDataFile,
  cancelGeoDataDownload: mocks.cancelGeoDataDownload
}))

vi.mock('@renderer/api/file', () => ({
  getFilePath: mocks.getFilePath
}))

vi.mock('@renderer/utils/ipc-channels', () => ({
  ON: {
    geoDataDownloadStatus: 'geoDataDownloadStatus'
  },
  onIpc: (_channel: string, listener: (payload?: GeoDataDownloadStatusEvent) => void) => {
    mocks.downloadListener = listener
    return () => {
      if (mocks.downloadListener === listener) {
        mocks.downloadListener = null
      }
    }
  }
}))

vi.mock('@renderer/utils/notify', () => ({
  notifyError: mocks.notifyError,
  notifySuccess: mocks.notifySuccess,
  notifyInfo: mocks.notifyInfo
}))

vi.mock('@renderer/i18n', () => ({
  useI18n: () => ({
    t: (key: string, params?: Record<string, string>) => {
      if (!params) return key
      return `${key}:${JSON.stringify(params)}`
    }
  })
}))

describe('splitGeoUrlForDisplay', () => {
  it('splits URL into prefix and trailing filename segment while keeping host-only URLs intact', () => {
    expect(
      splitGeoUrlForDisplay(
        'https://ghfast.top/https://github.com/MetaCubeX/meta-rules-dat/releases/download/latest/geoip-lite.dat'
      )
    ).toEqual({
      prefix:
        'https://ghfast.top/https://github.com/MetaCubeX/meta-rules-dat/releases/download/latest',
      suffix: '/geoip-lite.dat'
    })

    expect(splitGeoUrlForDisplay('https://example.com')).toEqual({
      prefix: 'https://example.com',
      suffix: ''
    })
    expect(splitGeoUrlForDisplay('')).toEqual({ prefix: '', suffix: '' })
  })
})

describe('GeoData', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.geoAutoUpdate = false
    mocks.downloadListener = null
    mocks.patchControledMihomoConfig.mockResolvedValue(undefined)
    mocks.mihomoUpgradeGeoFile.mockResolvedValue(undefined)
    mocks.importGeoDataFile.mockResolvedValue(undefined)
    mocks.cancelGeoDataDownload.mockResolvedValue(undefined)
    mocks.getFilePath.mockResolvedValue(undefined)
    mocks.getGeoDataStatus.mockResolvedValue([
      {
        key: 'mmdb',
        available: true
      },
      {
        key: 'asn',
        available: false
      }
    ])
  })

  afterEach(cleanup)

  it('renders clean single-line Geo rows with lightweight status dots (no inline status text or custom mirror cards) and downloads directly', async () => {
    const { container } = render(<GeoData />)
    await act(async () => {})

    expect(screen.queryAllByRole('textbox', { name: 'resources.geoip' })).toHaveLength(0)
    expect(screen.getByText('/geoip-lite.dat')).toBeTruthy()
    expect(screen.getByText('/GeoLite2-ASN.mmdb')).toBeTruthy()
    expect(screen.queryByText(/resources\.status/)).toBeNull()
    expect(screen.getByLabelText('resources.statusReady').className).toContain('bg-success')
    expect(screen.getByLabelText('resources.statusMissing').className).toContain('bg-default-300')
    expect(screen.queryByText('resources.mirrors')).toBeNull()

    const cardTexts = Array.from(container.firstElementChild?.children ?? []).map(
      (node) => node.textContent ?? ''
    )
    expect(cardTexts).toHaveLength(2)
    expect(cardTexts[0]).toContain('resources.geoip')
    expect(cardTexts[1]).toContain('resources.geoMode')

    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: /resources\.downloadGeoDataItem.*"resources\.geoip"/ })
      )
    })

    expect(mocks.mihomoUpgradeGeoFile).toHaveBeenCalledWith(
      'geoip',
      'https://ghfast.top/https://github.com/MetaCubeX/meta-rules-dat/releases/download/latest/geoip-lite.dat'
    )
    expect(mocks.notifySuccess).toHaveBeenCalled()
  })

  it('switches row inline to edit mode, supports reset and save, and cancels on Escape', async () => {
    await act(async () => {
      render(<GeoData />)
    })

    fireEvent.click(screen.getByRole('button', { name: 'common.edit resources.geoip' }))

    const input = screen.getByRole('textbox', { name: 'resources.geoip' }) as HTMLInputElement
    expect(input.value).toContain('ghfast.top')

    fireEvent.click(screen.getByRole('button', { name: 'common.reset resources.geoip' }))
    expect(input.value).toBe(
      'https://github.com/MetaCubeX/meta-rules-dat/releases/download/latest/geoip-lite.dat'
    )

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'common.save resources.geoip' }))
    })

    expect(mocks.patchControledMihomoConfig).toHaveBeenCalledWith({
      'geox-url': expect.objectContaining({
        geoip: 'https://github.com/MetaCubeX/meta-rules-dat/releases/download/latest/geoip-lite.dat'
      })
    })
    expect(screen.queryAllByRole('textbox', { name: 'resources.geoip' })).toHaveLength(0)

    fireEvent.click(screen.getByRole('button', { name: 'common.edit resources.geosite' }))
    const geositeInput = screen.getByRole('textbox', {
      name: 'resources.geosite'
    }) as HTMLInputElement
    fireEvent.change(geositeInput, { target: { value: 'https://example.com/custom.dat' } })
    fireEvent.keyDown(geositeInput, { key: 'Escape' })

    expect(screen.queryAllByRole('textbox', { name: 'resources.geosite' })).toHaveLength(0)
    expect(screen.getByText('/geosite.dat')).toBeTruthy()
  })

  it('imports local Geo file via native picker, renders streaming download progress, and cancels', async () => {
    mocks.getFilePath.mockResolvedValue(['C:/temp/ASN.mmdb'])

    await act(async () => {
      render(<GeoData />)
    })

    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: /resources\.importGeoDataItem.*"resources\.asn"/ })
      )
    })

    expect(mocks.getFilePath).toHaveBeenCalledWith(['mmdb', 'metadb'])
    expect(mocks.importGeoDataFile).toHaveBeenCalledWith('asn', 'C:/temp/ASN.mmdb')
    expect(mocks.notifySuccess).toHaveBeenCalled()

    await act(async () => {
      mocks.downloadListener?.({
        key: 'asn',
        status: 'downloading',
        downloadedBytes: 512 * 1024,
        totalBytes: 1024 * 1024,
        progress: 50,
        source: 'https://ghfast.top/ASN.mmdb',
        attempt: 1
      })
    })

    expect(screen.getByText(/resources\.downloadingProgress/)).toBeTruthy()

    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: /resources\.cancelDownloadItem.*"resources\.asn"/ })
      )
    })

    expect(mocks.cancelGeoDataDownload).toHaveBeenCalledWith('asn')
  })

  it('does not show loading spinner while file picker dialog is open, only during actual file import', async () => {
    let resolvePicker!: (value: string[] | undefined) => void
    let resolveImport!: () => void
    mocks.getFilePath.mockImplementation(
      () =>
        new Promise<string[] | undefined>((resolve) => {
          resolvePicker = resolve
        })
    )
    mocks.importGeoDataFile.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveImport = resolve
        })
    )

    await act(async () => {
      render(<GeoData />)
    })

    const importButton = screen.getByRole('button', {
      name: /resources\.importGeoDataItem.*"resources\.asn"/
    })

    fireEvent.click(importButton)
    expect(mocks.getFilePath).toHaveBeenCalledTimes(1)
    expect(importButton.hasAttribute('data-loading')).toBe(false)
    expect(importButton.hasAttribute('disabled')).toBe(false)

    // Re-clicking while picker dialog is open should not launch another picker dialog
    fireEvent.click(importButton)
    expect(mocks.getFilePath).toHaveBeenCalledTimes(1)

    await act(async () => {
      resolvePicker(['C:/temp/ASN.mmdb'])
      await Promise.resolve()
    })

    expect(mocks.importGeoDataFile).toHaveBeenCalledWith('asn', 'C:/temp/ASN.mmdb')
    expect(importButton.getAttribute('data-loading')).toBe('true')

    await act(async () => {
      resolveImport()
    })

    expect(importButton.hasAttribute('data-loading')).toBe(false)
    expect(mocks.notifySuccess).toHaveBeenCalled()
  })

  it('prevents NaN updates when clearing geo-update-interval and restores valid value on blur', async () => {
    mocks.geoAutoUpdate = true

    await act(async () => {
      render(<GeoData />)
    })

    const intervalInput = screen.getByDisplayValue('24') as HTMLInputElement
    fireEvent.change(intervalInput, { target: { value: '' } })
    expect(mocks.patchControledMihomoConfig).not.toHaveBeenCalled()

    fireEvent.blur(intervalInput)
    expect(intervalInput.value).toBe('24')

    fireEvent.change(intervalInput, { target: { value: '12' } })
    expect(mocks.patchControledMihomoConfig).toHaveBeenCalledWith({ 'geo-update-interval': 12 })
  })
})
