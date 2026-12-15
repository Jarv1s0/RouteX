import { describe, expect, it } from 'vitest'
import { areStringArraysEqual } from './array'

describe('areStringArraysEqual', () => {
  it('detects identical arrays and separator boundary differences', () => {
    expect(areStringArraysEqual([], [])).toBe(true)
    expect(areStringArraysEqual(['a', 'b'], ['a', 'b'])).toBe(true)
    expect(areStringArraysEqual(['a', 'b'], ['ab'])).toBe(false)
    expect(areStringArraysEqual(['a,b'], ['a', 'b'])).toBe(false)
    expect(areStringArraysEqual(['a', 'b'], ['a', 'c'])).toBe(false)
    expect(areStringArraysEqual(['a'], ['a', 'b'])).toBe(false)
  })
})
