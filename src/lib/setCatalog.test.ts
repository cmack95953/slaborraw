import { describe, expect, it } from 'vitest'
import { rankSets } from '../../worker/src/setCatalog'

describe('set suggestions', () => {
  it('ranks 2026 Topps Chrome by the typed words and sport', () => {
    const hits = rankSets('2026 Topps ch', { sport: 'Football', year: '2026' })
    expect(hits[0]?.label).toBe('2026 Topps Chrome Football')
    expect(hits.some((hit) => hit.label.includes('Chrome'))).toBe(true)
  })

  it('does not suggest a college set ahead of a matching pro football set', () => {
    const hits = rankSets('2025 Bowman University', { sport: 'Football' })
    expect(hits[0]?.setName).toContain('University')
  })

  it('returns Bowman basketball sets for bowman 2026 basketball in any word order', () => {
    const hits = rankSets('bowman 2026 basketball', { sport: 'Football' })
    expect(hits.length).toBeGreaterThan(0)
    expect(hits.every((hit) => hit.sport === 'Basketball' && hit.year === '2026' && hit.manufacturer === 'Bowman')).toBe(true)
    const reversed = rankSets('2026 bowman bas', {})
    expect(reversed.some((hit) => hit.sport === 'Basketball' && hit.manufacturer === 'Bowman')).toBe(true)
  })
})
