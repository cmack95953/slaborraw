import type { CardIdentification, RawCondition } from '../types'

export function listingCategory(card: CardIdentification): '183454' | '261328' {
  return card.sportOrCategory === 'Pokemon' ? '183454' : '261328'
}

export function listingTitle(card: CardIdentification): string {
  const parts = [
    card.year,
    card.manufacturer,
    card.setName,
    card.subsetInsert,
    card.playerOrPokemon,
    card.officialParallel,
    card.isAuto && !/\bauto/i.test(`${card.subsetInsert ?? ''} ${card.officialParallel ?? ''}`) ? 'Auto' : '',
    card.printRun,
    card.cardNumber ? `#${card.cardNumber.replace(/^#/, '')}` : '',
  ].filter(Boolean)
  let title = parts.join(' ').replace(/\s+/g, ' ').trim()
  if (title.length <= 80) return title
  title = [card.year, card.setName, card.playerOrPokemon, card.officialParallel, card.isAuto ? 'Auto' : '', card.printRun, card.cardNumber ? `#${card.cardNumber}` : '']
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
  return title.slice(0, 80).trim()
}

export function listingPrice(rawMedian: number | null): number {
  if (rawMedian == null || rawMedian <= 0) return 0
  return Math.round(rawMedian * 1.05 * 100) / 100
}

export function ungradedConditionId(condition: RawCondition, categoryId: string): string {
  if (condition === 'nm') return '400010'
  if (categoryId === '183454') {
    if (condition === 'lp') return '400015'
    if (condition === 'mp') return '400016'
    return '400017'
  }
  if (condition === 'lp') return '400011'
  if (condition === 'mp') return '400012'
  return '400013'
}

export function listingDescription(card: CardIdentification, condition: string): string {
  return [
    `${card.year} ${card.manufacturer} ${card.setName}`.trim(),
    `${card.playerOrPokemon}${card.cardNumber ? ` #${card.cardNumber}` : ''}`,
    card.officialParallel ? `Parallel: ${card.officialParallel}` : '',
    card.isAuto ? 'Autographed' : '',
    card.printRun ? `Serial numbered ${card.printRun}` : '',
    `Condition: ${condition}`,
    'Photos are of the actual card.',
  ].filter(Boolean).join('\n')
}
