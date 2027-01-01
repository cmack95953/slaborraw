import {
  ebayPageBlocked,
  ebaySoldSearchUrl,
  listingUrlAllowed,
  parseEbaySoldHtml,
  saleRejectReason,
  soldQuery,
  soldQueryVariants,
  sortRecentSales,
  type EbaySoldEnv,
  type SoldCard,
  type SoldSale,
} from './soldComps'
import { soldGradeArg, soldSearchGradeSuffix, type ParsedListingCard } from './opportunityParse'

const MOBILE_SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'

export interface ExactSoldResult {
  sales: SoldSale[]
  source: 'ebay-insights' | 'ebay-sold-page' | 'none'
  blocked: boolean
  error: string | null
}

async function ebayToken(env: EbaySoldEnv): Promise<string | null> {
  if (!env.EBAY_CLIENT_ID || !env.EBAY_CLIENT_SECRET) return null
  for (const host of ['https://api.ebay.com', 'https://api.sandbox.ebay.com']) {
    try {
      const response = await fetch(`${host}/identity/v1/oauth2/token`, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${btoa(`${env.EBAY_CLIENT_ID}:${env.EBAY_CLIENT_SECRET}`)}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: 'grant_type=client_credentials&scope=' + encodeURIComponent('https://api.ebay.com/oauth/api_scope'),
      })
      if (!response.ok) continue
      const data = (await response.json()) as { access_token?: string }
      if (data.access_token) return data.access_token
    } catch {
      // Try the other host.
    }
  }
  return null
}

async function insightsSales(query: string, env: EbaySoldEnv): Promise<SoldSale[] | null> {
  const token = await ebayToken(env)
  if (!token) return null
  for (const host of ['https://api.ebay.com', 'https://api.sandbox.ebay.com']) {
    try {
      const params = new URLSearchParams({ q: query, limit: '50' })
      const response = await fetch(`${host}/buy/marketplace_insights/v1_beta/item_sales/search?${params}`, {
        headers: { Authorization: `Bearer ${token}`, 'X-EBAY-C-MARKETPLACE-ID': 'EBAY_US' },
      })
      if (response.status === 401 || response.status === 403 || response.status === 404) continue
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
  return null
}

export async function fetchEbayHtml(url: string): Promise<{ status: number; html: string; blocked: boolean; error: string | null }> {
  try {
    const response = await fetch(url, {
      headers: {
        'User-Agent': MOBILE_SAFARI,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    })
    const html = await response.text()
    const blocked = ebayPageBlocked(response.status, html)
    return { status: response.status, html, blocked, error: blocked ? `eBay blocked the Worker fetch (HTTP ${response.status})` : null }
  } catch (error) {
    return { status: 0, html: '', blocked: true, error: error instanceof Error ? error.message : 'eBay fetch failed' }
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

/** Real eBay sold listings only. Never calls xAI and never estimates a price. */
export async function lookupExactEbaySales(
  card: SoldCard,
  env: EbaySoldEnv,
  parsed?: ParsedListingCard,
): Promise<ExactSoldResult> {
  const queries = queryFor(card, parsed)
  const grade = parsed ? soldGradeArg(parsed) : 'raw'
  const cacheKey = `opp-sold:v1:${typeof grade === 'string' ? grade : `${grade.grader}${grade.grade}`}:${queries[0]}`.toLowerCase()
  const cached = env.SLABORRAW_KV ? await env.SLABORRAW_KV.get(cacheKey) : null
  if (cached) {
    const parsedCache = JSON.parse(cached) as ExactSoldResult
    if (parsedCache.sales?.length) return parsedCache
  }

  const insights = await insightsSales(queries[0]!, env)
  if (insights?.length) {
    const matched = keepExact(insights, card, grade)
    if (matched.length) {
      const found: ExactSoldResult = { sales: matched, source: 'ebay-insights', blocked: false, error: null }
      if (env.SLABORRAW_KV) await env.SLABORRAW_KV.put(cacheKey, JSON.stringify(found), { expirationTtl: 60 * 60 * 6 })
      return found
    }
  }

  let blocked = false
  let lastError: string | null = null
  const merged: SoldSale[] = []
  for (const query of queries.slice(0, 2)) {
    const page = await fetchEbayHtml(ebaySoldSearchUrl(query))
    if (page.blocked) {
      blocked = true
      lastError = page.error
      continue
    }
    merged.push(...parseEbaySoldHtml(page.html))
  }
  const matched = keepExact(merged, card, grade)
  if (matched.length) {
    const found: ExactSoldResult = { sales: matched, source: 'ebay-sold-page', blocked: false, error: null }
    if (env.SLABORRAW_KV) await env.SLABORRAW_KV.put(cacheKey, JSON.stringify(found), { expirationTtl: 60 * 60 * 6 })
    return found
  }
  return {
    sales: [],
    source: 'none',
    blocked,
    error: blocked ? (lastError || 'eBay blocked sold-listing fetch') : 'No exact eBay sales found',
  }
}
