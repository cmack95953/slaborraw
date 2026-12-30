import { describe, expect, it } from 'vitest'
import { expectedGradedValue, gradeProbabilities } from './pregradeValue'
import type { CardAnalysis } from '../types'

describe('pre-grade expected value', () => {
  it('weights the estimated grade more heavily than the edges of the range', () => {
    const probs = gradeProbabilities({ usable: true, estimatedGrade: 9, rangeLow: 8, rangeHigh: 9, confidence: 'medium' })
    const nine = probs.find((item) => item.grade === 9)
    const eight = probs.find((item) => item.grade === 8)
    expect(nine?.probability).toBeGreaterThan(eight?.probability ?? 0)
  })

  it('does not value a likely PSA 8 as a PSA 10', () => {
    const analysis = {
      comps: {
        raw: { average: 40 },
        psa9: { average: 70 },
        psa10: { average: 200 },
      },
    } as CardAnalysis
    const value = expectedGradedValue(analysis, { usable: true, estimatedGrade: 8, rangeLow: 8, rangeHigh: 8, confidence: 'high' })
    expect(value).toBe(55)
  })
})
