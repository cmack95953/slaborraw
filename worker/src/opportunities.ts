import { ebayActiveSearchUrl, parseEbayActiveHtml, type ActiveListing } from './ebayActiveHtml'
import { searchBrowseListings, type EbayBrowseEnv } from './ebayBrowse'
import { fetchEbayHtml, lookupExactEbaySales } from './exactEbaySold'
import { buildDeal, parseCandidate, type OpportunityDeal } from './opportunityDeals'
import { cardIdentityKey, type CardHold, type OpportunitySport } from './opportunityParse'
import type { EbaySoldEnv } from './soldComps'

export interface OpportunityScanEnv extends EbaySoldEnv, EbayBrowseEnv {}

export interface OpportunityScanRequest {
  player: string
  sport: OpportunitySport
  hold: CardHold
  minPrice?: number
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
  fallback: 'device' | null
  cached: boolean
}

const SPORT_WORD: Record<OpportunitySport, string> = {
  NFL: 'football',
  NBA: 'basketball',
  MLB: 'baseball',
}

function searchQuery(player: string, sport: OpportunitySport, hold: CardHold): string {
  return [player, SPORT_WORD[sport], hold === 'slab' ? 'PSA' : '-PSA -BGS -SGC'].filter(Boolean).join(' ')
}

async function listingsFromPages(query: string, minPrice: number): Promise<{ listings: ActiveListing[]; blocked: boolean; error: string | null }> {
  const listings: ActiveListing[] = []
  let blocked = false
  let error: string | null = null
  for (const format of ['bin', 'auction'] as const) {
    const page = await fetchEbayHtml(ebayActiveSearchUrl(query, format, minPrice))
    if (page.blocked) {
      blocked = true
      error = page.error
      continue
    }
    listings.push(...parseEbayActiveHtml(page.html, format))
  }
  return { listings, blocked, error }
}

export async function scanPlayerOpportunities(env: OpportunityScanEnv, request: OpportunityScanRequest): Promise<OpportunityScanResult> {
  const minPrice = Math.max(200, request.minPrice ?? 200)
  const cacheKey = `opp-scan:v1:${request.sport}:${request.hold}:${request.player}:${minPrice}`.toLowerCase()
  const cached = env.SLABORRAW_KV ? await env.SLABORRAW_KV.get(cacheKey) : null
  if (cached) {
    const parsed = JSON.parse(cached) as OpportunityScanResult
    return { ...parsed, cached: true }
  }

  const query = searchQuery(request.player, request.sport, request.hold)
  let listings: ActiveListing[] = []
  let source: OpportunityScanResult['source'] = 'none'
  let reason: string | null = null
  let fallback: OpportunityScanResult['fallback'] = null

  const browseBin = await searchBrowseListings(env, query, 'bin', minPrice)
  const browseAuction = browseBin.configured && !browseBin.error
    ? await searchBrowseListings(env, query, 'auction', minPrice)
    : { listings: [], error: browseBin.error, configured: browseBin.configured }

  if (browseBin.listings.length || browseAuction.listings.length) {
    listings = [...browseBin.listings, ...browseAuction.listings].map((listing) => (
      listing.shipping == null ? { ...listing, shipping: 0 } : listing
    ))
    source = 'ebay-browse'
  } else {
    const pages = await listingsFromPages(query, minPrice)
    if (pages.listings.length) {
      listings = pages.listings
      source = 'ebay-search-page'
    } else {
      reason = browseBin.configured
        ? (browseBin.error || browseAuction.error || pages.error || 'No eBay listings returned')
        : (pages.blocked
          ? 'eBay Browse API keys are not configured, and eBay blocked the Worker from public search pages. On iPhone the app can fetch those pages directly. Add production EBAY_CLIENT_ID and EBAY_CLIENT_SECRET on the Worker for the website.'
          : (pages.error || 'No eBay listings returned'))
      fallback = 'device'
    }
  }

  const parsed = listings.flatMap((listing) => {
    const card = parseCandidate(listing, request.player, request.sport, request.hold)
    if (!card) return []
    if (listing.shipping == null) return []
    if (listing.price + listing.shipping < minPrice) return []
    return [{ listing, card }]
  })

  const unique = new Map<string, typeof parsed[number]['card']>()
  for (const item of parsed) {
    const key = cardIdentityKey(item.card)
    if (!unique.has(key) && unique.size < 8) unique.set(key, item.card)
  }

  const salesByKey = new Map<string, Awaited<ReturnType<typeof lookupExactEbaySales>>>()
  for (const [key, card] of unique) {
    salesByKey.set(key, await lookupExactEbaySales(card, env, card))
  }

  const deals: OpportunityDeal[] = []
  for (const item of parsed) {
    const key = cardIdentityKey(item.card)
    const sold = salesByKey.get(key)
    if (!sold) continue
    const deal = buildDeal({ listing: item.listing, card: item.card, sport: request.sport, sales: sold.sales })
    if (deal) deals.push(deal)
  }

  if (!deals.length && !reason) {
    const soldBlocked = [...salesByKey.values()].some((item) => item.blocked)
    if (!parsed.length) reason = listings.length ? 'Listings were found, but none parsed to an exact year, set, and grade with known shipping.' : 'No eBay listings at $200 or more for this player.'
    else if (soldBlocked) {
      reason = 'Active listings loaded, but eBay blocked sold-comp lookup on the Worker. On iPhone the app fetches sold pages directly. Comps stay empty until those real sales are available.'
      fallback = 'device'
    } else reason = 'No listing was at least 20% under 3 or more exact sales from the last 90 days.'
  }

  const result: OpportunityScanResult = {
    player: request.player,
    sport: request.sport,
    hold: request.hold,
    deals,
    listingCount: listings.length,
    parsedCount: parsed.length,
    source,
    reason,
    fallback,
    cached: false,
  }
  if (env.SLABORRAW_KV && (deals.length || listings.length)) {
    await env.SLABORRAW_KV.put(cacheKey, JSON.stringify(result), { expirationTtl: 12 * 60 })
  }
  return result
}
