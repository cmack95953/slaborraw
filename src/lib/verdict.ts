import type { CardAnalysis, PregradeResult, RoiResult, VerdictResult } from '../types'
import { expectedGradedValue } from './pregradeValue'
import { netIfGraded } from './roi'
import type { RoiSettings } from '../types'

export const GRADE_MIN_PSA10_NET = 50
export const PSA9_MINIMAL_LOSS = -15
export const HIGH_END_VALUE = 500
export const BORDERLINE_MIN_PSA10_NET = 20
export const WEAK_PSA10_MULTIPLIER = 1.75

const WEAK_PROFILE = /\b(thick|relic|motif|acetate|pitcher|veteran)\b/i

export function psa10Multiplier(analysis: CardAnalysis): number | null {
  const raw = analysis.comps.raw.average
  const psa10 = analysis.comps.psa10.average
  if (raw == null || psa10 == null || raw <= 0) return null
  return psa10 / raw
}

export function isHighEnd(analysis: CardAnalysis): boolean {
  const raw = analysis.comps.raw.average ?? 0
  const psa9 = analysis.comps.psa9.average ?? 0
  return raw >= HIGH_END_VALUE || psa9 >= HIGH_END_VALUE
}

export function hasWeakGradedProfile(analysis: CardAnalysis): boolean {
  const notes = analysis.comps.marketNotes.join(' ')
  const multiplier = psa10Multiplier(analysis)
  const weakNotes = WEAK_PROFILE.test(notes)
  const weakMult = multiplier != null && multiplier < WEAK_PSA10_MULTIPLIER
  return weakNotes && weakMult
}

export function computeVerdict(analysis: CardAnalysis, roi: RoiResult, pregrade?: PregradeResult | null, settings?: RoiSettings): VerdictResult {
  if (pregrade?.usable && pregrade.estimatedGrade != null && settings) {
    const expected = expectedGradedValue(analysis, pregrade)
    const raw = analysis.comps.raw.average
    if (expected != null && raw != null) {
      const net = netIfGraded(expected, raw, settings)
      const range = pregrade.rangeLow != null && pregrade.rangeHigh != null ? `${pregrade.rangeLow}–${pregrade.rangeHigh}` : String(pregrade.estimatedGrade)
      if (net >= 20 && (pregrade.rangeLow ?? pregrade.estimatedGrade) >= 9) {
        return {
          kind: 'GRADE',
          label: 'GRADE',
          reason: `Pre-grade estimate ${pregrade.estimatedGrade} (range ${range}). Expected graded value supports grading after fees.`,
        }
      }
      if (net >= 0) {
        return {
          kind: 'BORDERLINE',
          label: 'BORDERLINE / GEM-OR-BUST',
          reason: `Pre-grade estimate ${pregrade.estimatedGrade} (range ${range}). Grading only works if the card lands at the top of that range.`,
        }
      }
      return {
        kind: 'SELL_RAW',
        label: 'SELL RAW',
        reason: `Pre-grade estimate ${pregrade.estimatedGrade} (range ${range}). Expected graded value does not cover fees.`,
      }
    }
  }
  const net10 = roi.netPsa10
  const net9 = roi.netPsa9
  const highEnd = isHighEnd(analysis)
  const weak = hasWeakGradedProfile(analysis)

  const noPsaSales = analysis.comps.marketNotes.some((note) => /no psa sales yet/i.test(note))
    || analysis.comps.psa9.sourceTag === 'estimated' && /no psa sales yet/i.test(analysis.comps.psa9.estimationMethod || '')
    || analysis.comps.psa10.sourceTag === 'estimated' && /no psa sales yet/i.test(analysis.comps.psa10.estimationMethod || '')

  if (noPsaSales || net10 == null || net9 == null) {
    return {
      kind: 'HOLD_RAW',
      label: 'TOO NEW, HOLD RAW',
      reason: noPsaSales
        ? 'Too new, hold raw. No PSA sales yet, so the graded prices are estimates and grading is not justified.'
        : 'Too new, hold raw. Not enough market comps to justify grading fees and wait time.',
    }
  }

  if (highEnd && net10 > 0) {
    return {
      kind: 'GRADE',
      label: 'GRADE',
      reason: 'High-end card ($500+): authentication and a PSA slab protect value even if the gem premium is modest.',
    }
  }

  if (weak && net10 < GRADE_MIN_PSA10_NET) {
    return {
      kind: 'SELL_RAW',
      label: 'SELL RAW',
      reason: 'Thick-stock, veteran, or pitcher profile with a weak PSA 10 multiplier — graded upside does not cover fees.',
    }
  }

  if (net10 >= GRADE_MIN_PSA10_NET && net9 >= PSA9_MINIMAL_LOSS) {
    return {
      kind: 'GRADE',
      label: 'GRADE',
      reason: `PSA 10 net ${formatSigned(net10)} and PSA 9 is break-even or only a small loss.`,
    }
  }

  if (net10 >= BORDERLINE_MIN_PSA10_NET && net9 < PSA9_MINIMAL_LOSS) {
    return {
      kind: 'BORDERLINE',
      label: 'BORDERLINE / GEM-OR-BUST',
      reason: 'PSA 10 profits, but a PSA 9 loses money after fees. Only send if the card looks super clean.',
    }
  }

  return {
    kind: 'SELL_RAW',
    label: 'SELL RAW',
    reason: 'PSA 10 upside is too small to cover grading fees, shipping, and wait time.',
  }
}

function formatSigned(value: number): string {
  const abs = Math.abs(value).toLocaleString(undefined, { maximumFractionDigits: 0 })
  return value >= 0 ? `+$${abs}` : `-$${abs}`
}
