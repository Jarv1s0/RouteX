// @vitest-environment jsdom
import React from 'react'
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RemoteImage, resolveIconImageSrc, useResolvedImageSrc } from './remote-image'
import { getImageDataURL } from '@renderer/api/resource'

vi.mock('@renderer/api/resource', () => ({
  getImageDataURL: vi.fn()
}))

const Probe: React.FC<{ src?: string }> = ({ src }) => {
  const resolved = useResolvedImageSrc(src)
  if (!resolved.src || resolved.failed) {
    return <span data-testid="fallback">fallback</span>
  }
  return <img data-testid="resolved-img" src={resolved.src} alt="" onError={resolved.onError} />
}

describe('remote-image helpers', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
  })

  afterEach(cleanup)

  it('synchronously resolves local paths and inline SVGs', () => {
    expect(resolveIconImageSrc('  local-icon.png  ')).toBe('local-icon.png')
    expect(resolveIconImageSrc('<svg fill="#fff"></svg>')).toContain('data:image/svg+xml;utf8,')

    const { getByTestId, queryByTestId, rerender } = render(<Probe src="local-icon.png" />)
    expect((getByTestId('resolved-img') as HTMLImageElement).getAttribute('src')).toBe(
      'local-icon.png'
    )

    fireEvent.error(getByTestId('resolved-img'))
    expect(queryByTestId('resolved-img')).toBeNull()
    expect(getByTestId('fallback')).toBeTruthy()

    rerender(<Probe src="next-icon.png" />)
    expect((getByTestId('resolved-img') as HTMLImageElement).getAttribute('src')).toBe(
      'next-icon.png'
    )
  })

  it('deduplicates concurrent remote image fetches and caches them under routex prefix', async () => {
    const mockedGetImage = vi.mocked(getImageDataURL)
    let resolveFetch!: (val: string) => void
    mockedGetImage.mockImplementationOnce(
      () =>
        new Promise<string>((resolve) => {
          resolveFetch = resolve
        })
    )

    const { getAllByTestId } = render(
      <>
        <Probe src="https://example.com/shared.png" />
        <Probe src="https://example.com/shared.png" />
      </>
    )

    expect(mockedGetImage).toHaveBeenCalledTimes(1)

    await act(async () => {
      resolveFetch('data:image/png;base64,SHARED')
    })

    await waitFor(() => {
      const imgs = getAllByTestId('resolved-img')
      expect(imgs).toHaveLength(2)
      expect(imgs[0].getAttribute('src')).toBe('data:image/png;base64,SHARED')
    })

    expect(localStorage.getItem('routex:remote-image:https://example.com/shared.png')).toBe(
      'data:image/png;base64,SHARED'
    )
  })

  it('falls back gracefully in RemoteImage on load error', () => {
    const { container } = render(<RemoteImage src="broken.png" fallbackSrc="fallback.png" />)
    const img = container.querySelector('img')!
    expect(img.getAttribute('src')).toBe('broken.png')

    fireEvent.error(img)
    expect(img.getAttribute('src')).toBe('fallback.png')
  })

  it('retries a local image after switching away from a failed source', () => {
    const { getByTestId, rerender } = render(<Probe src="retry-local.png" />)
    fireEvent.error(getByTestId('resolved-img'))
    expect(getByTestId('fallback')).toBeTruthy()

    rerender(<Probe src="other-local.png" />)
    rerender(<Probe src="retry-local.png" />)
    expect(getByTestId('resolved-img').getAttribute('src')).toBe('retry-local.png')
  })

  it('displays a remote image when retrying a previously failed request succeeds', async () => {
    const mockedGetImage = vi.mocked(getImageDataURL)
    mockedGetImage.mockRejectedValueOnce(new Error('offline'))
    const { getByTestId, rerender } = render(<Probe src="https://example.com/retry.png" />)
    await act(async () => {})
    expect(getByTestId('fallback')).toBeTruthy()

    rerender(<Probe src="other.png" />)
    mockedGetImage.mockResolvedValueOnce('data:image/png;base64,RETRIED')
    rerender(<Probe src="https://example.com/retry.png" />)
    await waitFor(() => {
      expect(getByTestId('resolved-img').getAttribute('src')).toBe('data:image/png;base64,RETRIED')
    })
    expect(mockedGetImage).toHaveBeenCalledTimes(2)
  })
})
