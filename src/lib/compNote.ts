import type { PriceComp } from '../types'

export function psaPriceNote(comp: PriceComp | undefined, _grade: 'psa9' | 'psa10'): string | null {
  if (!comp) return null
  if (comp.average == null || comp.saleCount < 1) return 'No sales found'
  return null
}
