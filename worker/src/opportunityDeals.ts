import { saleRejectReason, sortRecentSales, type SoldSale } from './soldComps'
import { cardIdentityKey, parseListingCard, soldGradeArg, type CardHold, type OpportunitySport, type ParsedListingCard } from './opportunityParse'
import type { ActiveListing } from './ebayActiveHtml'
import { sameExactCardTitle } from './exactTitleMatch'

export const MIN_LISTING_TOTAL = 200
export const MIN_COMP_SALES = 2
export const COMP_WINDOW_DAYS = 180
export const DEFAULT_MIN_DISCOUNT = 20

export interface OpportunitySale {
  title: string
  price: number
  soldAt: string | null
  url: string
}

export interface OpportunityDeal {
  id: string
  source: 'ebay'
  sport: OpportunitySport
  hold: CardHold
  player: string
  title: string
  cardLabel: string
  year: string
  setName: string
  parallel: string | null
  serial: string | null
  cardNumber: string
  gradeLabel: string
  isAuto: boolean
  isRookie: boolean
  isSerial: boolean
  imageUrl: string | null
  listingUrl: string
  format: 'auction' | 'bin'
  price: number
  shipping: number
  total: number
  compAverage: number
  saleCount: number
  discountPct: number
  endsAt: string | null
  bidCount: number | null
  sales: OpportunitySale[]
  identityKey: string
}

export interface DealFilters {
  serial?: boolean
  auto?: boolean
  rookie?: boolean
  minDiscount?: number
  minPrice?: number
  maxPrice?: number | null
  playerQuery?: string
}

export function listingTotal(listing: Pick<ActiveListing, 'price' | 'shipping'>): number | null {
  if (listing.shipping == null || !Number.isFinite(listing.shipping) || listing.shipping < 0) return null
  const total = Math.round((listing.price + listing.shipping) * 100) / 100
  return Number.isFinite(total) ? total : null
}

export function soldAtMs(soldAt: string | null | undefined): number {
  if (!soldAt) return 0
  const parsed = Date.parse(soldAt)
  return Number.isFinite(parsed) ? parsed : 0
}

export function salesInWindow(sales: SoldSale[], now = Date.now(), days = COMP_WINDOW_DAYS): SoldSale[] {
  const cutoff = now - days * 24 * 60 * 60 * 1000
  return sortRecentSales(sales).filter((sale) => {
    const at = soldAtMs(sale.soldAt)
    return at >= cutoff && at <= now + 24 * 60 * 60 * 1000 && Number.isFinite(sale.price) && sale.price > 0
  })
}

export function qualifyingExactSales(sales: SoldSale[], card: ParsedListingCard, now = Date.now(), listingTitle?: string): SoldSale[] {
  const grade = soldGradeArg(card)
  const seen = new Set<string>()
  const kept = sales.filter((sale) => {
    if (saleRejectReason(sale.title, card, grade)) return false
    if (listingTitle && !sameExactCardTitle(listingTitle, sale.title, card.playerOrPokemon)) return false
    const key = sale.url.match(/\/itm\/(?:[^/?#]+\/)?(\d+)/)?.[1] ?? `${sale.url}|${sale.price}|${sale.soldAt ?? ''}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  return salesInWindow(kept, now)
}

export function averageSales(sales: SoldSale[]): number | null {
  if (!sales.length) return null
  return Math.round((sales.reduce((sum, sale) => sum + sale.price, 0) / sales.length) * 100) / 100
}

export function discountPct(total: number, average: number): number {
  if (!(average > 0)) return 0
  return Math.round(((average - total) / average) * 1000) / 10
}

export function buildDeal(options: {
  listing: ActiveListing
  card: ParsedListingCard
  sport: OpportunitySport
  sales: SoldSale[]
  now?: number
  minDiscount?: number
}): OpportunityDeal | null {
  const total = listingTotal(options.listing)
  if (total == null || total < MIN_LISTING_TOTAL) return null
  const sales = qualifyingExactSales(options.sales, options.card, options.now, options.listing.title)
  if (sales.length < MIN_COMP_SALES) return null
  const average = averageSales(sales)
  if (average == null) return null
  const discount = discountPct(total, average)
  if (discount < (options.minDiscount ?? DEFAULT_MIN_DISCOUNT)) return null
  const hold: CardHold = options.card.grade.slabbed ? 'slab' : 'raw'
  return {
    id: options.listing.id,
    source: 'ebay',
    sport: options.sport,
    hold,
    player: options.card.playerOrPokemon,
    title: options.listing.title,
    cardLabel: [
      options.card.year,
      options.card.manufacturer,
      options.card.setName,
      options.card.officialParallel,
      options.card.printRun,
      options.card.cardNumber ? `#${options.card.cardNumber}` : '',
    ].filter(Boolean).join(' '),
    year: options.card.year,
    setName: `${options.card.manufacturer} ${options.card.setName}`.trim(),
    parallel: options.card.officialParallel ?? null,
    serial: options.card.printRun ?? null,
    cardNumber: options.card.cardNumber,
    gradeLabel: options.card.grade.label,
    isAuto: options.card.isAuto,
    isRookie: options.card.isRookie,
    isSerial: options.card.isSerial,
    imageUrl: options.listing.imageUrl,
    listingUrl: options.listing.url,
    format: options.listing.format,
    price: options.listing.price,
    shipping: options.listing.shipping ?? 0,
    total,
    compAverage: average,
    saleCount: sales.length,
    discountPct: discount,
    endsAt: options.listing.endsAt,
    bidCount: options.listing.bidCount,
    sales: sales.map((sale) => ({ title: sale.title, price: sale.price, soldAt: sale.soldAt, url: sale.url })),
    identityKey: cardIdentityKey(options.card),
  }
}

export function filterDeals(deals: OpportunityDeal[], filters: DealFilters, hold: CardHold): OpportunityDeal[] {
  const minDiscount = filters.minDiscount ?? DEFAULT_MIN_DISCOUNT
  const minPrice = Math.max(MIN_LISTING_TOTAL, filters.minPrice ?? MIN_LISTING_TOTAL)
  const needle = (filters.playerQuery ?? '').trim().toLowerCase()
  return deals.filter((deal) => {
    if (deal.hold !== hold) return false
    if (deal.total < minPrice) return false
    if (filters.maxPrice != null && deal.total > filters.maxPrice) return false
    if (deal.discountPct < minDiscount) return false
    if (filters.serial && !deal.isSerial) return false
    if (filters.auto && !deal.isAuto) return false
    if (filters.rookie && !deal.isRookie) return false
    if (needle && !deal.player.toLowerCase().includes(needle) && !deal.title.toLowerCase().includes(needle)) return false
    return true
  })
}

export function sortEndingSoon(deals: OpportunityDeal[]): OpportunityDeal[] {
  return [...deals].sort((a, b) => {
    const left = a.endsAt ? Date.parse(a.endsAt) : Number.POSITIVE_INFINITY
    const right = b.endsAt ? Date.parse(b.endsAt) : Number.POSITIVE_INFINITY
    return left - right
  })
}

export function sortBuyNow(deals: OpportunityDeal[]): OpportunityDeal[] {
  return [...deals].sort((a, b) => b.discountPct - a.discountPct || a.total - b.total)
}

export function parseCandidate(listing: ActiveListing, player: string, sport: OpportunitySport, hold: CardHold): ParsedListingCard | null {
  const card = parseListingCard(listing.title, player, sport)
  if (!card) return null
  if (hold === 'raw' && card.grade.slabbed) return null
  if (hold === 'slab' && !card.grade.slabbed) return null
  return card
}
