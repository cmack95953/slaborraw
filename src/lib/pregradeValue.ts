import type { CardAnalysis } from '../types'

export interface PregradeEstimate {
  usable: boolean
  estimatedGrade: number | null
  rangeLow: number | null
  rangeHigh: number | null
  confidence: 'high' | 'medium' | 'low'
}

export function gradeProbabilities(pregrade: PregradeEstimate): Array<{ grade: number; probability: number }> {
  if (!pregrade.usable || pregrade.estimatedGrade == null) return []
  const low = pregrade.rangeLow ?? pregrade.estimatedGrade
  const high = pregrade.rangeHigh ?? pregrade.estimatedGrade
  const grades = []
  for (let grade = Math.round(low); grade <= Math.round(high); grade += 1) grades.push(grade)
  if (!grades.length) grades.push(Math.round(pregrade.estimatedGrade))
  const weight = pregrade.confidence === 'high' ? 0.7 : pregrade.confidence === 'medium' ? 0.55 : 0.4
  if (grades.length === 1) return [{ grade: grades[0], probability: 1 }]
  return grades.map((grade) => ({
    grade,
    probability: grade === Math.round(pregrade.estimatedGrade!) ? weight : (1 - weight) / (grades.length - 1),
  }))
}

export function expectedGradedValue(analysis: CardAnalysis, pregrade: PregradeEstimate): number | null {
  const probs = gradeProbabilities(pregrade)
  if (!probs.length) return null
  const raw = analysis.comps.raw.average
  const psa9 = analysis.comps.psa9.average
  const psa10 = analysis.comps.psa10.average
  let total = 0
  for (const item of probs) {
    const price = item.grade >= 10 ? psa10 : item.grade >= 9 ? psa9 : item.grade >= 8 && raw != null && psa9 != null ? (raw + psa9) / 2 : raw
    if (price == null) return null
    total += price * item.probability
  }
  return Math.round(total * 100) / 100
}
