import { describe, expect, it } from 'vitest'
import type { CardAnalysis } from '../types'
import { computeRoi, DEFAULT_SETTINGS, netIfGraded, recommendTier, roundDeclaredValue } from './roi'

const analysis: CardAnalysis = {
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
    raw: { average: 100, saleCount: 5, sourceTag: 'exact', estimationMethod: null },
    psa9: { average: 140, saleCount: 3, sourceTag: 'exact', estimationMethod: null },
    psa10: { average: 300, saleCount: 2, sourceTag: 'exact', estimationMethod: null },
    confidence: 'high',
    sourceUrls: [],
    marketNotes: [],
  },
}

describe('ROI math', () => {
  it('computes net as graded sale minus fees minus cost basis', () => {
    // 300 * 0.87 - (100 + 22 + 5) = 261 - 127 = 134
    expect(netIfGraded(300, 100, DEFAULT_SETTINGS)).toBeCloseTo(134)
    // 140 * 0.87 - 127 = 121.8 - 127 = -5.2
    expect(netIfGraded(140, 100, DEFAULT_SETTINGS)).toBeCloseTo(-5.2)
  })

  it('recalculates when settings change', () => {
    const cheap = computeRoi(analysis, DEFAULT_SETTINGS)
    const expensive = computeRoi(analysis, { ...DEFAULT_SETTINGS, gradingFee: 75 })
    expect(cheap.netPsa10).toBeGreaterThan(expensive.netPsa10 ?? 0)
    expect((cheap.netPsa10 ?? 0) - (expensive.netPsa10 ?? 0)).toBeCloseTo(53)
  })

  it('rounds declared value from the PSA 9 price', () => {
    expect(roundDeclaredValue(140)).toBe(150)
    expect(roundDeclaredValue(500)).toBe(500)
  })

  it('recommends a tier that covers declared value', () => {
    expect(recommendTier(400).name).toBe('Value Bulk')
    expect(recommendTier(900).maxDeclaredValue).toBeGreaterThanOrEqual(900)
  })

  it('flags insurance warning above $500', () => {
    const high = computeRoi(
      {
        ...analysis,
        comps: {
          ...analysis.comps,
          raw: { ...analysis.comps.raw, average: 520 },
        },
      },
      DEFAULT_SETTINGS,
    )
    expect(high.insuranceWarning).toBe(true)
  })
})
