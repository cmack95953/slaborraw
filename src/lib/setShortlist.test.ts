import { describe, expect, it } from 'vitest'
import { buildShortlist, cueKey, exactBackMatch, matchShortlist } from '../../worker/src/setShortlist'
import { CHROME_FOOTBALL_2025, CHROME_FOOTBALL_2026 } from '../../worker/src/chromeFootballChecklists'

describe('auto-detect shortlist', () => {
  it('puts session sets and cue mappings ahead of the catalog', () => {
    const shortlist = buildShortlist(
      { playerOrPokemon: 'Amon-Ra St. Brown', brandText: ['Topps', 'Chrome'], sportOrCategory: 'Football', designNotes: 'refractor' },
      [{ year: '2026', manufacturer: 'Topps', setName: 'Chrome', sport: 'Football', label: '2026 Topps Chrome Football', count: 4 }],
      [{ cues: 'topps chrome football refractor', year: '2025', manufacturer: 'Topps', setName: 'Chrome', sport: 'Football', label: '2025 Topps Chrome Football' }],
    )
    expect(shortlist[0]?.year).toBe('2025')
    expect(shortlist[1]?.year).toBe('2026')
    expect(shortlist.length).toBeGreaterThanOrEqual(3)
    expect(shortlist.length).toBeLessThanOrEqual(6)
  })

  it('matches a player and number against the cached checklist', async () => {
    const matches = await matchShortlist(
      { playerOrPokemon: 'Amon-Ra St. Brown', cardNumber: '100', sportOrCategory: 'Football' },
      [
        { year: '2026', manufacturer: 'Topps', setName: 'Chrome', sport: 'Football', label: '2026 Topps Chrome Football' },
        { year: '2025', manufacturer: 'Topps', setName: 'Chrome', sport: 'Football', label: '2025 Topps Chrome Football' },
      ],
      {},
    )
    expect(matches).toHaveLength(1)
    expect(matches[0]?.set.year).toBe('2026')
    expect(matches[0]?.card.cardNumber).toBe('100')
  })

  it('returns both years when the number is hidden and the player is on both checklists', async () => {
    const matches = await matchShortlist(
      { playerOrPokemon: 'Amon-Ra St. Brown', sportOrCategory: 'Football' },
      [
        { year: '2026', manufacturer: 'Topps', setName: 'Chrome', sport: 'Football', label: '2026 Topps Chrome Football' },
        { year: '2025', manufacturer: 'Topps', setName: 'Chrome', sport: 'Football', label: '2025 Topps Chrome Football' },
      ],
      {},
    )
    expect(matches.map((item) => item.set.year).sort()).toEqual(['2025', '2026'])
  })

  it('matches a back scan by exact card number', () => {
    const checklist = Object.entries(CHROME_FOOTBALL_2026).map(([cardNumber, playerOrPokemon]) => ({ cardNumber, playerOrPokemon }))
    expect(exactBackMatch(checklist, '100', '')?.playerOrPokemon).toBe('Amon-Ra St. Brown')
    expect(exactBackMatch(checklist, '100', 'Amon-Ra St. Brown')?.cardNumber).toBe('100')
    expect(exactBackMatch(Object.entries(CHROME_FOOTBALL_2025).map(([cardNumber, playerOrPokemon]) => ({ cardNumber, playerOrPokemon })), '100', 'Amon-Ra St. Brown')).toBeNull()
  })

  it('builds a stable cue key from brand and design', () => {
    expect(cueKey({ playerOrPokemon: 'Test', brandText: ['Topps', 'Chrome'], designNotes: 'Refractor', sportOrCategory: 'Football' })).toContain('topps chrome')
  })
})
