import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import CountryFlag from '@renderer/components/base/country-flag'
import FlaggedName from '@renderer/components/base/flagged-name'
import { addFlag, normalizeNodeName } from './flags'

describe('normalizeNodeName', () => {
  it('removes repeated country flags and keeps one emoji', () => {
    expect(normalizeNodeName('🇯🇵 🇯🇵 JP东京-01')).toEqual({
      label: '东京-01',
      flag: '🇯🇵'
    })
  })

  it('detects a country from its name when no flag is embedded', () => {
    expect(normalizeNodeName('Tokyo Japan 02')).toEqual({
      label: 'Tokyo Japan 02',
      flag: '🇯🇵'
    })
  })

  it('detects flags from code prefixes joined to localized region names', () => {
    expect(normalizeNodeName('US 美国-Texas-Vless')).toEqual({
      label: '美国-Texas-Vless',
      flag: '🇺🇸'
    })
    expect(normalizeNodeName('CN 台湾·电信01')).toEqual({
      label: '台湾·电信01',
      flag: '🇹🇼'
    })
  })

  it('leaves names without a recognized country unchanged', () => {
    expect(normalizeNodeName('Custom Route 01')).toEqual({
      label: 'Custom Route 01',
      flag: ''
    })
  })

  it('preserves explicit flags even without a matching country alias', () => {
    expect(normalizeNodeName('🇺🇸 🇺🇸 Texas-01')).toEqual({
      label: 'Texas-01',
      flag: '🇺🇸'
    })
    expect(addFlag('🇺🇸 🇺🇸 Texas-01')).toBe('🇺🇸 Texas-01')
    expect(normalizeNodeName('🇨🇳 Shanghai')).toEqual({ label: 'Shanghai', flag: '🇨🇳' })
  })

  it('renders one emoji without SVG or a duplicate in the label', () => {
    const name = renderToStaticMarkup(
      createElement(FlaggedName, { name: '🇺🇸 🇺🇸 美国-Texas-Vless' })
    )
    const emptyFlag = renderToStaticMarkup(createElement(CountryFlag, { flag: '' }))

    expect(name.match(/🇺🇸/gu)).toHaveLength(1)
    expect(name).not.toContain('<svg')
    expect(name).toContain('flag-emoji')
    expect(name).toContain('美国-Texas-Vless')
    expect(emptyFlag).toBe('')
  })

  it('lets a supplied custom icon take precedence over the detected flag', () => {
    const name = renderToStaticMarkup(
      createElement(FlaggedName, { name: 'US 美国-Texas-Vless', showFlag: false })
    )

    expect(name).not.toContain('🇺🇸')
    expect(name).toContain('美国-Texas-Vless')
  })

  it('does not restore flags in the label for names containing only flags', () => {
    expect(normalizeNodeName('🇺🇸 🇺🇸')).toEqual({ label: '', flag: '🇺🇸' })
    expect(addFlag('🇺🇸 🇺🇸')).toBe('🇺🇸')
  })
})
