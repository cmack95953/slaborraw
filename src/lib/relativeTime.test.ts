import { describe, expect, it } from 'vitest'
import { relativeTime, updatedLabel } from './relativeTime'

describe('relativeTime', () => {
  const now = Date.parse('2026-12-30T21:00:00Z')

  it('formats recent timestamps', () => {
    expect(relativeTime(now - 20_000, now)).toBe('just now')
    expect(relativeTime(now - 5 * 60_000, now)).toBe('5m ago')
    expect(relativeTime(now - 3 * 60 * 60_000, now)).toBe('3h ago')
    expect(relativeTime(now - 2 * 24 * 60 * 60_000, now)).toBe('2d ago')
    expect(relativeTime(null, now)).toBe('never')
  })

  it('prefixes the collection label', () => {
    expect(updatedLabel(now - 12 * 60_000, now)).toBe('Updated 12m ago')
  })
})
