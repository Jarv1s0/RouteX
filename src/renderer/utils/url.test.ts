import { describe, expect, it } from 'vitest'
import { extractHostname } from './url'

describe('extractHostname', () => {
  it('extracts hostname from full URLs and strips ports or paths from plain inputs', () => {
    expect(extractHostname('https://sub.example.com:8443/path?a=1')).toBe('sub.example.com')
    expect(extractHostname('  example.org/test/path  ')).toBe('example.org')
    expect(extractHostname('api.internal:8080')).toBe('api.internal')
    expect(extractHostname('   ')).toBe('')
  })
})
