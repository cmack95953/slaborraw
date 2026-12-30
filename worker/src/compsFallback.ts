import type { CardAnalysis } from './schema'

export const NO_PSA_SALES = 'No PSA sales yet'

type Comp = CardAnalysis['comps']['raw']

const UNAVAILABLE: Comp = {
  average: null,
  saleCount: 0,
  sourceTag: 'estimated',
  estimationMethod: 'Unavailable',
}

export function missingPrice(comp: Comp | null | undefined): boolean {
  return comp?.average == null
}

export function estimateFromRaw(raw: number, grade: 'psa9' | 'psa10', basis: string): Comp {
  const multiplier = grade === 'psa10' ? 3 : 1.2
  return {
    average: Math.round(raw * multiplier * 100) / 100,
    saleCount: 0,
    sourceTag: 'estimated',
    estimationMethod: `${NO_PSA_SALES}. Estimated from ${basis} at about ${multiplier}x raw.`,
  }
}

export function labelNoPsaSales(comp: Comp, basis: string): Comp {
  if (comp.average == null) return comp
  const method = comp.estimationMethod || ''
  if (method.includes(NO_PSA_SALES)) return { ...comp, sourceTag: 'estimated' }
  return {
    ...comp,
    sourceTag: 'estimated',
    estimationMethod: `${NO_PSA_SALES}. ${method || `Estimated from ${basis}`}`,
  }
}

export function fillFromRaw(
  raw: Comp,
  psa9: Comp,
  psa10: Comp,
): { psa9: Comp; psa10: Comp; filled: boolean } {
  if (raw.average == null) return { psa9, psa10, filled: false }
  const basis = raw.sourceTag === 'exact' ? 'raw sold comps' : raw.estimationMethod || 'raw comps'
  return {
    psa9: missingPrice(psa9) ? estimateFromRaw(raw.average, 'psa9', basis) : psa9,
    psa10: missingPrice(psa10) ? estimateFromRaw(raw.average, 'psa10', basis) : psa10,
    filled: missingPrice(psa9) || missingPrice(psa10),
  }
}

export function unavailableComp(): Comp {
  return { ...UNAVAILABLE }
}
