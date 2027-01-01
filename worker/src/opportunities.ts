import { searchBrowseListings, ebayProductionReady, type EbayBrowseEnv } from './ebayBrowse'
import { lookupExactEbaySales } from './exactEbaySold'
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

const SPORT_WORD: Record<OpportunitySport, string> = {
  NFL: 'football',
  NBA: 'basketball',
  MLB: 'baseball',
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

  const cacheKey = `opp-scan:v2:${request.sport}:${request.hold}:${request.player}:${minPrice}`.toLowerCase()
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

  const listings = [...browseBin.listings, ...browseAuction.listings]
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
    if (!unique.has(key) && unique.size < 6) unique.set(key, item.card)
  }

  const salesByKey = new Map<string, Awaited<ReturnType<typeof lookupExactEbaySales>>>()
  for (const [key, card] of unique) {
    salesByKey.set(key, await lookupExactEbaySales(card, env, card))
  }

  const deals: OpportunityDeal[] = []
  for (const item of parsed) {
    const sold = salesByKey.get(cardIdentityKey(item.card))
    if (!sold) continue
    const deal = buildDeal({ listing: item.listing, card: item.card, sport: request.sport, sales: sold.sales })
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
      reason = 'Active listings loaded from the eBay Browse API, but sold comps are not available on the Worker. Marketplace Insights is a restricted eBay API. On iPhone, SlabOrRaw can fetch a few sold pages for these exact cards.'
      fallback = 'sold'
      for (const item of parsed) {
        if (pending.length >= 6) break
        if (!pending.some((entry) => cardIdentityKey(entry.card) === cardIdentityKey(item.card))) pending.push(item)
      }
    } else reason = 'No listing was at least 20% under 3 or more exact sales from the last 90 days.'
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
  if (env.SLABORRAW_KV && listings.length) {
    await env.SLABORRAW_KV.put(cacheKey, JSON.stringify(result), { expirationTtl: 12 * 60 })
  }
  return result
}
