import { CapacitorHttp, registerPlugin } from '@capacitor/core'
import { ebayActiveSearchUrl, parseEbayActiveHtml, type ActiveListing } from '../../../worker/src/ebayActiveHtml'
import { ebayPageBlocked, ebaySoldSearchUrl, parseEbaySoldHtml, soldQuery, soldQueryVariants, type SoldSale } from '../../../worker/src/soldComps'
import { buildDeal, parseCandidate, type OpportunityDeal } from '../../../worker/src/opportunityDeals'
import { cardIdentityKey, soldGradeArg, soldSearchGradeSuffix, type CardHold, type OpportunitySport } from '../../../worker/src/opportunityParse'
import { isNativeApp } from '../native'
import type { OpportunityScanResult } from '../../../worker/src/opportunities'

const MOBILE_SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'

interface EbayPagePlugin {
  load(options: { url: string; timeoutMs?: number }): Promise<{ html: string; status: number; url: string; timedOut: boolean }>
}

const EbayPage = registerPlugin<EbayPagePlugin>('EbayPage')

async function fetchHtml(url: string): Promise<{ html: string; blocked: boolean; error: string | null }> {
  try {
    const response = await CapacitorHttp.get({
      url,
      headers: {
        'User-Agent': MOBILE_SAFARI,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      responseType: 'text',
      connectTimeout: 15000,
      readTimeout: 20000,
    })
    const html = typeof response.data === 'string' ? response.data : JSON.stringify(response.data ?? '')
    if (!ebayPageBlocked(response.status, html)) return { html, blocked: false, error: null }
  } catch {
    // Fall through to the hidden Safari view.
  }
  try {
    const view = await EbayPage.load({ url, timeoutMs: 15000 })
    const html = view.html ?? ''
    if (!ebayPageBlocked(view.status || 0, html)) return { html, blocked: false, error: null }
    return { html, blocked: true, error: 'eBay challenged the phone fetch' }
  } catch (error) {
    return { html: '', blocked: true, error: error instanceof Error ? error.message : 'Phone eBay fetch failed' }
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function soldForCard(card: NonNullable<ReturnType<typeof parseCandidate>>): Promise<SoldSale[]> {
  const grade = soldGradeArg(card)
  const queries = grade === 'raw' || grade === 'psa9' || grade === 'psa10'
    ? soldQueryVariants(card, grade)
    : [`${soldQuery(card)} ${soldSearchGradeSuffix(card)}`.trim()]
  const sales: SoldSale[] = []
  for (const query of queries.slice(0, 2)) {
    const page = await fetchHtml(ebaySoldSearchUrl(query))
    if (page.blocked) continue
    sales.push(...parseEbaySoldHtml(page.html))
    if (sales.length >= 3) break
    await delay(200)
  }
  return sales
}

export async function scanPlayerOnDevice(player: string, sport: OpportunitySport, hold: CardHold, minPrice = 200): Promise<OpportunityScanResult | null> {
  if (!isNativeApp()) return null
  const sportWord = sport === 'NFL' ? 'football' : sport === 'NBA' ? 'basketball' : 'baseball'
  const query = `${player} ${sportWord} ${hold === 'slab' ? 'PSA' : ''}`.trim()
  const listings: ActiveListing[] = []
  let blocked = false
  let error: string | null = null
  for (const format of ['bin', 'auction'] as const) {
    const page = await fetchHtml(ebayActiveSearchUrl(query, format, minPrice))
    if (page.blocked) {
      blocked = true
      error = page.error
      continue
    }
    listings.push(...parseEbayActiveHtml(page.html, format))
    await delay(200)
  }
  if (!listings.length) {
    return {
      player,
      sport,
      hold,
      deals: [],
      listingCount: 0,
      parsedCount: 0,
      source: 'none',
      reason: blocked ? (error || 'eBay blocked the phone fetch of active listings') : 'No eBay listings at $200 or more for this player.',
      fallback: null,
      cached: false,
    }
  }

  const parsed = listings.flatMap((listing) => {
    const card = parseCandidate(listing, player, sport, hold)
    if (!card || listing.shipping == null) return []
    if (listing.price + listing.shipping < minPrice) return []
    return [{ listing, card }]
  })

  const unique = new Map<string, (typeof parsed)[number]['card']>()
  for (const item of parsed) {
    const key = cardIdentityKey(item.card)
    if (!unique.has(key) && unique.size < 6) unique.set(key, item.card)
  }

  const salesByKey = new Map<string, SoldSale[]>()
  for (const [key, card] of unique) {
    salesByKey.set(key, await soldForCard(card))
    await delay(200)
  }

  const deals: OpportunityDeal[] = []
  for (const item of parsed) {
    const sales = salesByKey.get(cardIdentityKey(item.card)) ?? []
    const deal = buildDeal({ listing: item.listing, card: item.card, sport, sales })
    if (deal) deals.push(deal)
  }

  return {
    player,
    sport,
    hold,
    deals,
    listingCount: listings.length,
    parsedCount: parsed.length,
    source: 'ebay-search-page',
    reason: deals.length ? null : (parsed.length ? 'No listing was at least 20% under 3 or more exact sales from the last 90 days.' : 'Listings were found, but none parsed to an exact year, set, and grade with known shipping.'),
    fallback: null,
    cached: false,
  }
}
