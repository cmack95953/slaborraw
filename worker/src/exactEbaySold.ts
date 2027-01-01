import {
  listingUrlAllowed,
  saleRejectReason,
  soldQuery,
  soldQueryVariants,
  sortRecentSales,
  type EbaySoldEnv,
  type SoldCard,
  type SoldSale,
} from './soldComps'
import { soldGradeArg, soldSearchGradeSuffix, type ParsedListingCard } from './opportunityParse'
import { lookupFanaticsSales, type FetchBudget } from './fanaticsSold'

export interface ExactSoldResult {
  sales: SoldSale[]
  source: 'ebay-insights' | 'ebay-sold-page' | 'fanatics-sales' | 'none'
  blocked: boolean
  error: string | null
}

function ebayApiHost(env: EbaySoldEnv): string {
  return env.EBAY_ENV === 'production' ? 'https://api.ebay.com' : 'https://api.sandbox.ebay.com'
}

async function ebayToken(env: EbaySoldEnv): Promise<string | null> {
  if (!env.EBAY_CLIENT_ID || !env.EBAY_CLIENT_SECRET) return null
  try {
    const response = await fetch(`${ebayApiHost(env)}/identity/v1/oauth2/token`, {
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

async function insightsSales(query: string, env: EbaySoldEnv): Promise<SoldSale[] | null> {
  const token = await ebayToken(env)
  if (!token) return null
  try {
    const params = new URLSearchParams({ q: query, limit: '50' })
    const response = await fetch(`${ebayApiHost(env)}/buy/marketplace_insights/v1_beta/item_sales/search?${params}`, {
      headers: { Authorization: `Bearer ${token}`, 'X-EBAY-C-MARKETPLACE-ID': 'EBAY_US' },
    })
    if (response.status === 401 || response.status === 403 || response.status === 404) return null
    if (!response.ok) return null
    const data = (await response.json()) as {
      itemSales?: Array<{ title?: string; lastSoldPrice?: { value?: string }; lastSoldDate?: string; itemWebUrl?: string; image?: { imageUrl?: string } }>
    }
    return (data.itemSales ?? []).flatMap((item) => {
      const price = item.lastSoldPrice?.value ? Number(item.lastSoldPrice.value) : NaN
      if (!item.title || !Number.isFinite(price) || price <= 0 || !item.itemWebUrl) return []
      return [{ title: item.title, price, soldAt: item.lastSoldDate ?? null, url: item.itemWebUrl, platform: 'eBay', imageUrl: item.image?.imageUrl ?? null }]
    })
  } catch {
    return null
  }
}

function queryFor(card: SoldCard, parsed?: ParsedListingCard): string[] {
  const grade = parsed ? soldGradeArg(parsed) : 'raw'
  if (grade === 'raw' || grade === 'psa9' || grade === 'psa10') return soldQueryVariants(card, grade)
  return [`${soldQuery(card)} ${parsed ? soldSearchGradeSuffix(parsed) : ''}`.trim()]
}

function keepExact(sales: SoldSale[], card: SoldCard, grade: ReturnType<typeof soldGradeArg>): SoldSale[] {
  const seen = new Set<string>()
  const kept = sales.filter((sale) => {
    if (!listingUrlAllowed(sale.url, sale.platform) || saleRejectReason(sale.title, card, grade)) return false
    const key = sale.url.match(/\/itm\/(?:[^/?#]+\/)?(\d+)/)?.[1] ?? sale.url
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  return sortRecentSales(kept).slice(0, 20)
}

export const WORKER_SOLD_BLOCKED = 'Sold comps need eBay Marketplace Insights, or the iPhone app fetching a small number of sold pages. The Worker cannot read public eBay sold search pages.'

/** Real eBay sold listings only. Never calls xAI and never estimates a price. */
export async function lookupExactEbaySales(
  card: SoldCard,
  env: EbaySoldEnv,
  parsed?: ParsedListingCard,
  budget?: FetchBudget,
): Promise<ExactSoldResult> {
  const queries = queryFor(card, parsed)
  const grade = parsed ? soldGradeArg(parsed) : 'raw'
  const cacheKey = `opp-sold:v3:${typeof grade === 'string' ? grade : `${grade.grader}${grade.grade}`}:${queries[0]}`.toLowerCase()
  // Deals (parsed cards) cache comps in one blob per player instead, to stay under the subrequest limit.
  const cached = env.SLABORRAW_KV && !parsed ? await env.SLABORRAW_KV.get(cacheKey) : null
  if (cached) {
    const parsedCache = JSON.parse(cached) as ExactSoldResult
    if (parsedCache.sales?.length) return parsedCache
  }

  // Marketplace Insights is not granted to this keyset (403), so Deals skips that call to save subrequests.
  const insights = env.EBAY_ENV === 'production' && !parsed ? await insightsSales(queries[0]!, env) : null
  if (insights?.length) {
    const matched = keepExact(insights, card, grade)
    if (matched.length) {
      const found: ExactSoldResult = { sales: matched, source: 'ebay-insights', blocked: false, error: null }
      if (env.SLABORRAW_KV) await env.SLABORRAW_KV.put(cacheKey, JSON.stringify(found), { expirationTtl: 60 * 60 * 6 })
      return found
    }
  }

  // Public eBay sold pages block Cloudflare and other cloud IPs. Do not scrape them from the Worker.
  // Fanatics Collect publishes real completed sales (title, price, date) and is reachable from the Worker.
  if (parsed) {
    const fanatics = await lookupFanaticsSales(parsed, budget)
    if (fanatics.ok) {
      const matched = keepExact(fanatics.sales, card, grade)
      const found: ExactSoldResult = { sales: matched, source: matched.length ? 'fanatics-sales' : 'none', blocked: false, error: null }
      if (matched.length && env.SLABORRAW_KV && !parsed) await env.SLABORRAW_KV.put(cacheKey, JSON.stringify(found), { expirationTtl: 60 * 60 * 6 })
      return found
    }
  }

  return {
    sales: [],
    source: 'none',
    blocked: true,
    error: WORKER_SOLD_BLOCKED,
  }
}
