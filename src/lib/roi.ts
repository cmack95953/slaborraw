import type { CardAnalysis, PsaTierRecommendation, RoiResult, RoiSettings } from '../types'

export const DEFAULT_SETTINGS: RoiSettings = {
  gradingFee: 22,
  shippingBuffer: 5,
  sellingFeePct: 13,
}

export const FEE_PRESETS = [
  { id: 'value-bulk', label: 'Value Bulk', fee: 22 },
  { id: 'value', label: 'Value', fee: 25 },
  { id: 'regular', label: 'Regular', fee: 75 },
  { id: 'express', label: 'Express', fee: 150 },
] as const

/**
 * PSA max insured / declared values used to recommend a covering tier.
 * Fees here are catalog-style guides; the calculator uses the user's fee setting.
 */
export const PSA_DECLARED_TIERS: Array<{ name: string; fee: number; maxDeclaredValue: number }> = [
  { name: 'Value Bulk', fee: 22, maxDeclaredValue: 500 },
  { name: 'Value', fee: 25, maxDeclaredValue: 500 },
  { name: 'Regular', fee: 75, maxDeclaredValue: 1500 },
  { name: 'Express', fee: 150, maxDeclaredValue: 2500 },
  { name: 'Super Express', fee: 300, maxDeclaredValue: 5000 },
  { name: 'Walk-Through', fee: 600, maxDeclaredValue: 10000 },
  { name: 'Premium', fee: 1000, maxDeclaredValue: 25000 },
]

export function netProceeds(salePrice: number, sellingFeePct: number): number {
  return salePrice * (1 - sellingFeePct / 100)
}

export function netIfGraded(
  gradedPrice: number,
  rawValue: number,
  settings: RoiSettings,
): number {
  return netProceeds(gradedPrice, settings.sellingFeePct) - (rawValue + settings.gradingFee + settings.shippingBuffer)
}

export function roundDeclaredValue(psa9Price: number): number {
  if (psa9Price <= 0) return 0
  return Math.ceil(psa9Price / 25) * 25
}

export function recommendTier(declaredValue: number): PsaTierRecommendation {
  const covering = PSA_DECLARED_TIERS.find((tier) => declaredValue <= tier.maxDeclaredValue)
  const tier = covering ?? PSA_DECLARED_TIERS[PSA_DECLARED_TIERS.length - 1]
  return {
    name: tier.name,
    fee: tier.fee,
    maxDeclaredValue: tier.maxDeclaredValue,
    reason:
      declaredValue <= 0
        ? 'Declared value unavailable; confirm the PSA 9 price before submitting.'
        : `Declared value $${declaredValue.toLocaleString()} fits ${tier.name} (max insured $${tier.maxDeclaredValue.toLocaleString()}).`,
  }
}

export function computeRoi(analysis: CardAnalysis, settings: RoiSettings): RoiResult {
  const raw = analysis.comps.raw.average
  const psa9 = analysis.comps.psa9.average
  const psa10 = analysis.comps.psa10.average

  const netPsa10 = raw != null && psa10 != null ? netIfGraded(psa10, raw, settings) : null
  const netPsa9 = raw != null && psa9 != null ? netIfGraded(psa9, raw, settings) : null
  const totalCostBasis = raw != null ? raw + settings.gradingFee + settings.shippingBuffer : null

  const declaredBase = psa9 ?? psa10 ?? raw
  const declaredValue = declaredBase != null ? roundDeclaredValue(declaredBase) : null
  const recommendedTier = recommendTier(declaredValue ?? 0)

  const highRaw = raw != null && raw > 500
  const highPsa9 = psa9 != null && psa9 > 500
  const insuranceWarning = highRaw || highPsa9
  const selectedCovers = declaredValue != null && declaredValue <= recommendedTier.maxDeclaredValue

  let insuranceWarningReason: string | null = null
  if (insuranceWarning) {
    insuranceWarningReason =
      'Raw or PSA 9 value exceeds $500. Do not underinsure this card on a Value / Value Bulk tier (max insured $500).'
  } else if (declaredValue != null && declaredValue > 500 && !selectedCovers) {
    insuranceWarningReason = `Declared value $${declaredValue} exceeds the recommended tier cap.`
  }

  return {
    netPsa10,
    netPsa9,
    totalCostBasis,
    declaredValue,
    recommendedTier,
    insuranceWarning,
    insuranceWarningReason,
  }
}

export function formatMoney(value: number | null | undefined, digits = 0): string {
  if (value == null || Number.isNaN(value)) return '—'
  const sign = value < 0 ? '-' : ''
  return `${sign}$${Math.abs(value).toLocaleString(undefined, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}`
}
