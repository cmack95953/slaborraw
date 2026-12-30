import type { PriceComp } from '../types'

export function psaPriceNote(comp: PriceComp | undefined, grade: 'psa9' | 'psa10'): string | null {
  if (!comp) return null
  const text = `${comp.estimationMethod ?? ''}`
  if (/no psa sales yet/i.test(text)) return 'No PSA sales yet'
  if (comp.average == null && grade) return 'No PSA sales yet'
  return null
}
