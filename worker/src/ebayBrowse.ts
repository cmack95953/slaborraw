import type { ActiveListing } from './ebayActiveHtml'

export interface EbayBrowseEnv {
  EBAY_CLIENT_ID?: string
  EBAY_CLIENT_SECRET?: string
  EBAY_ENV?: string
}

interface BrowseItem {
  itemId?: string
  title?: string
  itemWebUrl?: string
  itemHref?: string
  price?: { value?: string }
  currentBidPrice?: { value?: string }
  bidCount?: number
  buyingOptions?: string[]
  itemEndDate?: string
  image?: { imageUrl?: string }
  thumbnailImages?: Array<{ imageUrl?: string }>
  shippingOptions?: Array<{ shippingCost?: { value?: string }; shippingCostType?: string }>
  seller?: { username?: string; feedbackPercentage?: string; feedbackScore?: number }
}

export function ebayBrowseConfigured(env: EbayBrowseEnv): boolean {
  return Boolean(env.EBAY_CLIENT_ID && env.EBAY_CLIENT_SECRET)
}

export function ebayBrowseHost(env: EbayBrowseEnv): string {
  return env.EBAY_ENV === 'production' ? 'https://api.ebay.com' : 'https://api.sandbox.ebay.com'
}

export function ebayProductionReady(env: EbayBrowseEnv): boolean {
  return ebayBrowseConfigured(env) && env.EBAY_ENV === 'production'
}

export async function applicationToken(env: EbayBrowseEnv): Promise<string | null> {
  if (!ebayBrowseConfigured(env)) return null
  const host = ebayBrowseHost(env)
  try {
    const response = await fetch(`${host}/identity/v1/oauth2/token`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${btoa(`${env.EBAY_CLIENT_ID}:${env.EBAY_CLIENT_SECRET}`)}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials&scope=' + encodeURIComponent('https://api.ebay.com/oauth/api_scope'),
    })
    if (!response.ok) return null
    const data = (await response.json()) as { access_token?: string }
    return data.access_token ?? null
  } catch {
    return null
  }
}

function shippingFrom(item: BrowseItem): number | null {
  const option = item.shippingOptions?.[0]
  if (!option) return null
  if (option.shippingCostType === 'CALCULATED' && option.shippingCost?.value == null) return null
  const value = option.shippingCost?.value
  if (value == null || value === '') return option.shippingCostType === 'FIXED' ? 0 : null
  const amount = Number(value)
  return Number.isFinite(amount) && amount >= 0 ? amount : null
}

function listingFromItem(item: BrowseItem, format: 'auction' | 'bin'): ActiveListing | null {
  const title = item.title?.trim() || ''
  const url = item.itemWebUrl || ''
  if (!title || !url) return null
  const auction = (item.buyingOptions ?? []).includes('AUCTION')
  if (format === 'auction' && !auction) return null
  if (format === 'bin' && auction && !(item.buyingOptions ?? []).includes('FIXED_PRICE')) return null
  const price = Number(format === 'auction' ? (item.currentBidPrice?.value ?? item.price?.value) : item.price?.value)
  if (!Number.isFinite(price) || price <= 0) return null
  return {
    id: (item.itemId || url).replace(/^v1\|/, '').split('|')[0] || url,
    title,
    url: url.split('?')[0]!,
    imageUrl: item.image?.imageUrl || item.thumbnailImages?.[0]?.imageUrl || null,
    format,
    price,
    shipping: shippingFrom(item),
    bidCount: item.bidCount ?? (format === 'auction' ? 0 : null),
    endsAt: item.itemEndDate ?? null,
    source: 'ebay',
    seller: item.seller?.username ?? null,
    sellerFeedbackPct: item.seller?.feedbackPercentage != null ? Number(item.seller.feedbackPercentage) : null,
    sellerFeedbackScore: item.seller?.feedbackScore ?? null,
  }
}

export async function searchBrowseListings(
  env: EbayBrowseEnv,
  query: string,
  format: 'auction' | 'bin',
  minPrice = 200,
): Promise<{ listings: ActiveListing[]; error: string | null; configured: boolean }> {
  if (!ebayBrowseConfigured(env)) {
    return { listings: [], error: 'eBay Browse API keys are not configured', configured: false }
  }
  if (env.EBAY_ENV !== 'production') {
    return { listings: [], error: 'Live Deals needs EBAY_ENV=production and a production eBay keyset. Sandbox listings are not real cards.', configured: true }
  }
  const token = await applicationToken(env)
  if (!token) return { listings: [], error: 'eBay application token failed. Check EBAY_CLIENT_ID and EBAY_CLIENT_SECRET.', configured: true }
  const params = new URLSearchParams({
    q: query,
    limit: '50',
    filter: [
      'priceCurrency:USD',
      `price:[${minPrice}..]`,
      format === 'auction' ? 'buyingOptions:{AUCTION}' : 'buyingOptions:{FIXED_PRICE}',
      'deliveryCountry:US',
    ].join(','),
  })
  const headers = {
    Authorization: `Bearer ${token}`,
    'X-EBAY-C-MARKETPLACE-ID': 'EBAY_US',
    'X-EBAY-C-ENDUSERCTX': 'contextualLocation=country%3DUS%2Czip%3D10001',
  }
  try {
    const response = await fetch(`${ebayBrowseHost(env)}/buy/browse/v1/item_summary/search?${params}`, { headers })
    if (!response.ok) {
      const body = await response.text()
      return { listings: [], error: `eBay Browse API failed (${response.status}) ${body.slice(0, 120)}`, configured: true }
    }
    const data = (await response.json()) as { itemSummaries?: BrowseItem[] }
    const listings = (data.itemSummaries ?? []).flatMap((item) => {
      const listing = listingFromItem(item, format)
      return listing ? [listing] : []
    })
    return { listings, error: null, configured: true }
  } catch (error) {
    return { listings: [], error: error instanceof Error ? error.message : 'eBay Browse API request failed', configured: true }
  }
}

export async function probeEbayBrowse(env: EbayBrowseEnv): Promise<{ configured: boolean; ok: boolean; error: string | null }> {
  if (!ebayBrowseConfigured(env)) return { configured: false, ok: false, error: 'EBAY_CLIENT_ID and EBAY_CLIENT_SECRET are not set' }
  if (env.EBAY_ENV !== 'production') return { configured: true, ok: false, error: 'EBAY_ENV is sandbox. Live Deals needs production keys and EBAY_ENV=production.' }
  const token = await applicationToken(env)
  if (!token) return { configured: true, ok: false, error: 'eBay application token failed' }
  return { configured: true, ok: true, error: null }
}

export interface FeedListing extends ActiveListing {
  seller?: string | null
  sellerFeedbackPct?: number | null
  sellerFeedbackScore?: number | null
}

function ebayDate(ms: number): string {
  return new Date(ms).toISOString().replace(/\.\d{3}Z$/, '.000Z')
}

/** Feed search: up to 200 listings. Auctions are limited to those ending within the window and sorted ending soonest. */
export async function searchFeedListings(
  env: EbayBrowseEnv,
  token: string,
  query: string,
  format: 'auction' | 'bin',
  options: { minPrice?: number; endsBeforeMs?: number; nowMs?: number } = {},
): Promise<{ listings: FeedListing[]; error: string | null }> {
  const minPrice = options.minPrice ?? 200
  const filters = [
    'priceCurrency:USD',
    `price:[${minPrice}..]`,
    format === 'auction' ? 'buyingOptions:{AUCTION}' : 'buyingOptions:{FIXED_PRICE}',
    'deliveryCountry:US',
  ]
  if (format === 'auction' && options.endsBeforeMs) {
    filters.push(`itemEndDate:[${ebayDate(options.nowMs ?? Date.now())}..${ebayDate(options.endsBeforeMs)}]`)
  }
  const params = new URLSearchParams({ q: query, limit: '200', filter: filters.join(','), category_ids: '212' })
  if (format === 'auction') params.set('sort', 'endingSoonest')
  try {
    const response = await fetch(`${ebayBrowseHost(env)}/buy/browse/v1/item_summary/search?${params}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        'X-EBAY-C-MARKETPLACE-ID': 'EBAY_US',
        'X-EBAY-C-ENDUSERCTX': 'contextualLocation=country%3DUS%2Czip%3D10001',
      },
    })
    if (!response.ok) {
      const body = await response.text()
      return { listings: [], error: `eBay Browse API failed (${response.status}) ${body.slice(0, 120)}` }
    }
    const data = (await response.json()) as { itemSummaries?: BrowseItem[] }
    const listings = (data.itemSummaries ?? []).flatMap((item) => {
      const listing = listingFromItem(item, format) as FeedListing | null
      return listing ? [listing] : []
    })
    return { listings, error: null }
  } catch (error) {
    return { listings: [], error: error instanceof Error ? error.message : 'eBay Browse API request failed' }
  }
}
