import type { CardIdentification } from '../types'
import { formatPsaEntryString, normalizePrintRun } from './psaFormatter'

export function cardSearchQuery(card: CardIdentification): string {
  const printRun = normalizePrintRun(card.printRun)
  return [
    card.year,
    card.manufacturer,
    card.setName,
    card.subsetInsert,
    card.playerOrPokemon,
    card.officialParallel,
    card.cardNumber ? `#${card.cardNumber.replace(/^#/, '')}` : '',
    printRun,
    card.language && card.language.toLowerCase() !== 'english' ? card.language : '',
  ]
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function ebaySoldUrl(query: string): string {
  const params = new URLSearchParams({
    _nkw: query,
    LH_Sold: '1',
    LH_Complete: '1',
  })
  return `https://www.ebay.com/sch/i.html?${params.toString()}`
}

export function verifyLinks(card: CardIdentification) {
  const base = cardSearchQuery(card) || formatPsaEntryString(card)
  return {
    query: base,
    ebayRaw: ebaySoldUrl(base),
    ebayPsa9: ebaySoldUrl(`${base} PSA 9`),
    ebayPsa10: ebaySoldUrl(`${base} PSA 10`),
    point130: `https://130point.com/sales/?q=${encodeURIComponent(base)}`,
    priceCharting: `https://www.pricecharting.com/search-products?q=${encodeURIComponent(base)}&type=prices`,
  }
}
