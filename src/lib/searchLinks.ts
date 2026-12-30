import type { CardIdentification } from '../types'
import { traitWords } from './cardTraits'
import { normalizePrintRun, normalizeYear } from './psaFormatter'

export type SaleGrade = 'raw' | 'psa9' | 'psa10'

export function tightCardQuery(card: CardIdentification): string {
  const printRun = normalizePrintRun(card.printRun)
  const number = card.cardNumber.replace(/^#/, '').trim()
  return [
    normalizeYear(card.year),
    card.setName,
    card.playerOrPokemon,
    card.officialParallel,
    ...traitWords(card),
    number,
    printRun,
    card.language && card.language.toLowerCase() !== 'english' ? card.language : '',
  ]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function gradeQuery(card: CardIdentification, grade: SaleGrade): string {
  const base = tightCardQuery(card)
  if (grade === 'psa10') return `${base} PSA 10`.trim()
  if (grade === 'psa9') return `${base} PSA 9`.trim()
  return `${base} -PSA -BGS -SGC -CGC`.trim()
}

export function ebaySoldUrl(query: string): string {
  const params = new URLSearchParams({
    _nkw: query,
    LH_Sold: '1',
    LH_Complete: '1',
    _sop: '13',
  })
  return `https://www.ebay.com/sch/i.html?${params.toString()}`
}

/** Card Ladder Pro search. The app reads the `query` parameter on /search. */
export function cardLadderUrl(query: string): string {
  return `https://app.cardladder.com/search?query=${encodeURIComponent(query)}`
}

export function altUrl(query: string): string {
  return `https://alt.xyz/browse?q=${encodeURIComponent(query)}`
}

export function saleLinks(card: CardIdentification, grade: SaleGrade) {
  const query = gradeQuery(card, grade)
  return {
    query,
    ebay: ebaySoldUrl(query),
    cardLadder: cardLadderUrl(query),
  }
}

export function cardSearchQuery(card: CardIdentification): string {
  return tightCardQuery(card)
}

export function verifyLinks(card: CardIdentification) {
  const base = tightCardQuery(card)
  return {
    query: base,
    ebayRaw: ebaySoldUrl(gradeQuery(card, 'raw')),
    ebayPsa9: ebaySoldUrl(gradeQuery(card, 'psa9')),
    ebayPsa10: ebaySoldUrl(gradeQuery(card, 'psa10')),
    point130: `https://130point.com/sales/?q=${encodeURIComponent(base)}`,
    priceCharting: `https://www.pricecharting.com/search-products?q=${encodeURIComponent(base)}&type=prices`,
    alt: altUrl(base),
    cardLadder: cardLadderUrl(base),
  }
}
