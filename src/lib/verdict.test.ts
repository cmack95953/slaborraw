import { describe, expect, it } from 'vitest'
import type { CardAnalysis } from '../types'
import { computeRoi, DEFAULT_SETTINGS } from './roi'
import { computeVerdict } from './verdict'

function analysisWith(raw: number, psa9: number, psa10: number, notes: string[] = []): CardAnalysis {
  return {
    identification: {
      year: '2024',
      manufacturer: 'Topps',
      setName: 'Chrome',
      subsetInsert: null,
      cardNumber: '1',
      playerOrPokemon: 'Test',
      officialParallel: null,
      printRun: null,
      sportOrCategory: 'Baseball',
      language: 'English',
      rarityArtType: null,
      isRookie: true,
      confidence: 'high',
      alternatives: [],
      slabbed: false,
      grader: null,
      grade: null,
      certNumber: null,
    },
    psaEntryString: '',
    psaManual: {
      year: '2024',
      brandSet: 'Topps Chrome',
      cardNumber: '1',
      playerVariety: 'Test',
      serialNumberedTo: '',
    },
    comps: {
      raw: { average: raw, saleCount: 5, sourceTag: 'exact', estimationMethod: null },
      psa9: { average: psa9, saleCount: 3, sourceTag: 'exact', estimationMethod: null },
      psa10: { average: psa10, saleCount: 2, sourceTag: 'exact', estimationMethod: null },
      confidence: 'high',
      sourceUrls: [],
      marketNotes: notes,
    },
  }
}

describe('verdict engine', () => {
  it('returns GRADE when PSA 10 upside is strong and PSA 9 is near break-even', () => {
    const analysis = analysisWith(80, 130, 280)
    const verdict = computeVerdict(analysis, computeRoi(analysis, DEFAULT_SETTINGS))
    expect(verdict.kind).toBe('GRADE')
  })

  it('returns BORDERLINE when PSA 10 profits but PSA 9 loses money', () => {
    const analysis = analysisWith(90, 95, 260)
    const verdict = computeVerdict(analysis, computeRoi(analysis, DEFAULT_SETTINGS))
    expect(verdict.kind).toBe('BORDERLINE')
    expect(verdict.reason.toLowerCase()).toContain('super clean')
  })

  it('returns SELL RAW when PSA 10 upside cannot cover fees', () => {
    const analysis = analysisWith(40, 45, 55)
    const verdict = computeVerdict(analysis, computeRoi(analysis, DEFAULT_SETTINGS))
    expect(verdict.kind).toBe('SELL_RAW')
  })

  it('returns GRADE for high-end cards where a slab protects value', () => {
    const analysis = analysisWith(620, 700, 900)
    const verdict = computeVerdict(analysis, computeRoi(analysis, DEFAULT_SETTINGS))
    expect(verdict.kind).toBe('GRADE')
  })

  it('holds a brand-new card raw when PSA sales are missing', () => {
    const analysis = analysisWith(40, 48, 120)
    analysis.comps.psa9 = { average: 48, saleCount: 0, sourceTag: 'estimated', estimationMethod: 'No PSA sales yet. Estimated from raw sold comps at about 1.2x raw.' }
    analysis.comps.psa10 = { average: 120, saleCount: 0, sourceTag: 'estimated', estimationMethod: 'No PSA sales yet. Estimated from raw sold comps at about 3x raw.' }
    analysis.comps.marketNotes = ['No PSA sales yet']
    const verdict = computeVerdict(analysis, computeRoi(analysis, DEFAULT_SETTINGS))
    expect(verdict.kind).toBe('HOLD_RAW')
    expect(verdict.label).toBe('TOO NEW, HOLD RAW')
  })

  it('returns SELL RAW for weak pitcher/veteran multipliers', () => {
    const analysis = analysisWith(20, 22, 30, ['Pitcher autos have lower PSA 10 multipliers'])
    const verdict = computeVerdict(analysis, computeRoi(analysis, DEFAULT_SETTINGS))
    expect(verdict.kind).toBe('SELL_RAW')
  })
})
