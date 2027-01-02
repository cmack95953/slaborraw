import { describe, expect, it } from 'vitest'
import { detectCaseHit } from '../../worker/src/caseHits'
import { parseOpportunityTitle } from '../../worker/src/opportunityParse'

describe('Case Hits & SSP detection', () => {
  it('tags NFL/NBA/MLB/Pokemon case hits accurately', () => {
    const samples: Array<[string, 'NFL' | 'NBA' | 'MLB' | 'Pokemon', string]> = [
      ['2024 Donruss Optic Drake Maye Downtown #D-12 PSA 10', 'NFL', 'Downtown'],
      ['2024 Absolute Football Jayden Daniels Horizontal Kaboom #K-4', 'NFL', 'Kaboom'],
      ['2023 Prizm Victor Wembanyama Color Blast SSP', 'NBA', 'Color Blast'],
      ['2024 Topps Chrome Shohei Ohtani Superfractor 1/1', 'MLB', 'Superfractor 1/1'],
      ['2024 Topps Series 1 Elly De La Cruz Golden Mirror Image Variation SSP', 'MLB', 'Golden Mirror SSP'],
      ['2005 EX Deoxys Kyogre Gold Star 103/107 PSA 5', 'Pokemon', 'Gold Star'],
      ['2021 Evolving Skies Umbreon VMAX 215/203 Alt Art Secret Rare', 'Pokemon', 'Alt Art'],
      ['2024 Prizm Football Drake Maye Silver Prizm #329', 'NFL', ''],
    ]
    for (const [title, sport, expected] of samples) {
      const card = parseOpportunityTitle(title, sport)
      const hit = detectCaseHit(title, card, sport)
      expect(hit ?? '').toBe(expected)
    }
  })
})
