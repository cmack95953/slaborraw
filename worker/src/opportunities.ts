import { searchBrowseListings, ebayProductionReady, type EbayBrowseEnv } from './ebayBrowse'
import { lookupExactEbaySales } from './exactEbaySold'
import type { SoldSale } from './soldComps'
import { buildDeal, parseCandidate, type OpportunityDeal } from './opportunityDeals'
import { cardIdentityKey, type CardHold, type OpportunitySport, type ParsedListingCard } from './opportunityParse'
import type { ActiveListing } from './ebayActiveHtml'
import type { EbaySoldEnv } from './soldComps'

export interface OpportunityScanEnv extends EbaySoldEnv, EbayBrowseEnv {}

export interface OpportunityScanRequest {
  player: string
  sport: OpportunitySport
  hold: CardHold
  minPrice?: number
}

export interface OpportunityPendingCard {
  listing: ActiveListing
  card: ParsedListingCard
}

export interface OpportunityScanResult {
  player: string
  sport: OpportunitySport
  hold: CardHold
  deals: OpportunityDeal[]
  listingCount: number
  parsedCount: number
  source: 'ebay-browse' | 'ebay-search-page' | 'none'
  reason: string | null
  fallback: 'sold' | null
  pending: OpportunityPendingCard[]
  cached: boolean
}

export const DEALS_SETUP_REASON = 'Deals needs production eBay Browse API keys on the Worker. Create a Production keyset at developer.ebay.com → Application Keys, store the App ID as EBAY_CLIENT_ID and the Cert ID as EBAY_CLIENT_SECRET, set EBAY_ENV=production, then redeploy the Worker. Public eBay search pages block the Worker and cloud IPs, so the phone should not scrape 40 players.'

const MAX_COMP_CARDS = 80
/** Fanatics fetches allowed per scan. The Worker gets 50 subrequests: eBay token + search twice, KV read/write. */
const MAX_COMP_FETCHES = 40

const SPORT_WORD: Record<OpportunitySport, string> = {
  NFL: 'football',
  NBA: 'basketball',
  MLB: 'baseball',
  Pokemon: 'pokemon card',
}

function searchQuery(player: string, sport: OpportunitySport, hold: CardHold): string {
  return [player, SPORT_WORD[sport], hold === 'slab' ? 'PSA' : ''].filter(Boolean).join(' ')
}

function emptyResult(request: OpportunityScanRequest, reason: string): OpportunityScanResult {
  return {
    player: request.player,
    sport: request.sport,
    hold: request.hold,
    deals: [],
    listingCount: 0,
    parsedCount: 0,
    source: 'none',
    reason,
    fallback: null,
    pending: [],
    cached: false,
  }
}

export async function scanPlayerOpportunities(env: OpportunityScanEnv, request: OpportunityScanRequest): Promise<OpportunityScanResult> {
  const minPrice = Math.max(200, request.minPrice ?? 200)
  if (!ebayProductionReady(env)) {
    return emptyResult(request, DEALS_SETUP_REASON)
  }

  const cacheKey = `opp-scan:v8:${request.sport}:${request.hold}:${request.player}:${minPrice}`.toLowerCase()
  const cached = env.SLABORRAW_KV ? await env.SLABORRAW_KV.get(cacheKey) : null
  if (cached) {
    const parsed = JSON.parse(cached) as OpportunityScanResult
    return { ...parsed, pending: parsed.pending ?? [], cached: true }
  }

  const query = searchQuery(request.player, request.sport, request.hold)
  const browseBin = await searchBrowseListings(env, query, 'bin', minPrice)
  const browseAuction = browseBin.error
    ? { listings: [], error: browseBin.error, configured: browseBin.configured }
    : await searchBrowseListings(env, query, 'auction', minPrice)

  if (browseBin.error && !browseBin.listings.length && !browseAuction.listings.length) {
    return emptyResult(request, browseBin.error || browseAuction.error || 'eBay Browse API returned no listings')
  }

  const scanNow = Date.now()
  const listings = [...browseBin.listings, ...browseAuction.listings].filter((listing) => {
    if (listing.format !== 'auction') return true
    const end = listing.endsAt ? Date.parse(listing.endsAt) : Number.NaN
    return Number.isFinite(end) && end > scanNow && end <= scanNow + 6 * 60 * 60 * 1000
  })
  const parsed = listings.flatMap((listing) => {
    const card = parseCandidate(listing, request.player, request.sport, request.hold)
    if (!card) return []
    if (listing.shipping == null) return []
    if (listing.price + listing.shipping < minPrice) return []
    return [{ listing, card }]
  })

  const unique = new Map<string, ParsedListingCard>()
  for (const item of parsed) {
    const key = cardIdentityKey(item.card)
    if (!unique.has(key) && unique.size < MAX_COMP_CARDS) unique.set(key, item.card)
  }

  // Per-card sold lookups are cached in one KV blob per player so later scans reuse them
  // and spend this request's fetch budget on cards that have not been looked up yet.
  const blobKey = `opp-comps:v2:${request.sport}:${request.hold}:${request.player}`.toLowerCase()
  type CompEntry = { at: number; sales: SoldSale[] }
  let blob: Record<string, CompEntry> = {}
  if (env.SLABORRAW_KV) {
    try {
      const raw = await env.SLABORRAW_KV.get(blobKey)
      if (raw) blob = JSON.parse(raw) as Record<string, CompEntry>
    } catch {
      blob = {}
    }
  }
  const COMP_TTL_MS = 6 * 60 * 60 * 1000
  const salesByKey = new Map<string, Awaited<ReturnType<typeof lookupExactEbaySales>>>()
  const budget = { used: 0, max: MAX_COMP_FETCHES }
  let compsIncomplete = false
  let blobDirty = false
  const nowMs = Date.now()
  for (const [key, card] of unique) {
    const hit = blob[key]
    if (hit && nowMs - hit.at < COMP_TTL_MS) {
      salesByKey.set(key, { sales: hit.sales, source: hit.sales.length ? 'fanatics-sales' : 'none', blocked: false, error: null })
      continue
    }
    if (budget.used >= budget.max) {
      compsIncomplete = true
      continue
    }
    const before = budget.used
    const sold = await lookupExactEbaySales(card, env, card, budget)
    if (budget.used === before && sold.blocked) compsIncomplete = true
    salesByKey.set(key, sold)
    if (!sold.blocked) {
      blob[key] = { at: nowMs, sales: sold.sales.slice(0, 40) }
      blobDirty = true
    }
  }
  if (env.SLABORRAW_KV && blobDirty) {
    const pruned: Record<string, CompEntry> = {}
    for (const [key, entry] of Object.entries(blob)) {
      if (nowMs - entry.at < COMP_TTL_MS) pruned[key] = entry
    }
    try {
      await env.SLABORRAW_KV.put(blobKey, JSON.stringify(pruned), { expirationTtl: 60 * 60 * 6 })
    } catch {
      // Cache is best effort.
    }
  }

  const deals: OpportunityDeal[] = []
  for (const item of parsed) {
    const sold = salesByKey.get(cardIdentityKey(item.card))
    if (!sold) continue
    const deal = buildDeal({ listing: item.listing, card: item.card, sport: request.sport, sales: sold.sales, minDiscount: 0.1 })
    if (deal) deals.push(deal)
  }

  const soldBlocked = [...salesByKey.values()].some((item) => item.blocked)
  let reason: string | null = null
  let fallback: OpportunityScanResult['fallback'] = null
  const pending: OpportunityPendingCard[] = []

  if (!deals.length) {
    if (!listings.length) reason = 'No eBay listings at $200 or more for this player.'
    else if (!parsed.length) reason = listings.some((listing) => listing.shipping == null)
      ? 'Listings were found, but eBay did not return shipping, or none parsed to an exact year, set, and grade.'
      : 'Listings were found, but none parsed to an exact year, set, and grade with known shipping.'
    else if (soldBlocked) {
      reason = 'Active listings loaded from the eBay Browse API, but sold comps could not be loaded right now.'
    } else reason = 'No listing was under 2 or more exact sales from the last 180 days.'
  }

  const result: OpportunityScanResult = {
    player: request.player,
    sport: request.sport,
    hold: request.hold,
    deals,
    listingCount: listings.length,
    parsedCount: parsed.length,
    source: listings.length ? 'ebay-browse' : 'none',
    reason,
    fallback,
    pending,
    cached: false,
  }
  if (env.SLABORRAW_KV && listings.length && !compsIncomplete) {
    await env.SLABORRAW_KV.put(cacheKey, JSON.stringify(result), { expirationTtl: 12 * 60 })
  }
  return result
}
