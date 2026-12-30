import type { CardIdentification } from '../types'

export function traitWords(card: Pick<CardIdentification, 'isAuto' | 'isRelic' | 'relicType' | 'officialParallel' | 'subsetInsert'>): string[] {
  const hay = `${card.subsetInsert ?? ''} ${card.officialParallel ?? ''}`.toLowerCase()
  const words: string[] = []
  if (card.isAuto && !/\bauto/.test(hay)) words.push('Auto')
  if (card.isRelic) {
    const patch = card.relicType === 'patch'
    if (patch && !/\bpatch\b/.test(hay)) words.push('Patch')
    if (!patch && !/\brelic\b|\bmemorabilia\b/.test(hay)) words.push('Relic')
  }
  return words
}

export function traitBadges(card: Pick<CardIdentification, 'isAuto' | 'isRelic' | 'relicType'> | null | undefined): string[] {
  if (!card) return []
  const badges: string[] = []
  if (card.isAuto) badges.push('Auto')
  if (card.isRelic) badges.push(card.relicType === 'patch' ? 'Patch' : 'Relic')
  return badges
}
