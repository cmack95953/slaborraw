import { cardQuery } from './prompt'
import { callGrok, extractJson } from './xai'

export interface SoldSale {
  title: string
  price: number
  soldAt: string | null
  url: string
  platform: string
  imageUrl?: string | null
}

export interface SoldCard {
  year?: string
  manufacturer?: string
  setName?: string
  subsetInsert?: string | null
  playerOrPokemon?: string
  officialParallel?: string | null
  cardNumber?: string
  printRun?: string | null
  language?: string | null
  isAuto?: boolean
  isRelic?: boolean
  relicType?: string | null
}

export interface SoldComp {
  average: number | null
  saleCount: number
  sourceTag: 'exact' | 'estimated'
  estimationMethod: string | null
}

export interface EbaySoldEnv {
  EBAY_CLIENT_ID?: string
  EBAY_CLIENT_SECRET?: string
  EBAY_ENV?: string
  XAI_API_KEY?: string
  RESEARCH_MODEL?: string
  MODEL?: string
  SLABORRAW_KV?: {
    get(key: string): Promise<string | null>
    put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>
  }
}

export type SoldSource = 'ebay-sold-page' | 'ebay-insights' | 'xai-listings' | 'none'

const NO_SALES: SoldComp = {
  average: null,
  saleCount: 0,
  sourceTag: 'exact',
  estimationMethod: 'No sales found',
}

const BROWSER_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
  'Cache-Control': 'no-cache',
  'Upgrade-Insecure-Requests': '1',
}

export function soldQuery(card: SoldCard, grade?: 'raw' | 'psa9' | 'psa10'): string {
  const base = cardQuery(card)
  if (grade === 'psa10') return `${base} PSA 10`.trim()
  if (grade === 'psa9') return `${base} PSA 9`.trim()
  return base
}

export function ebaySoldSearchUrl(query: string): string {
  const params = new URLSearchParams({
    _nkw: query,
    LH_Sold: '1',
    LH_Complete: '1',
    _sop: '13',
  })
  return `https://www.ebay.com/sch/i.html?${params.toString()}`
}

function tokens(value: string): string[] {
  return value.toLowerCase().replace(/[^a-z0-9/]+/g, ' ').split(/\s+/).filter(Boolean)
}

function hasPrintRun(title: string, printRun: string | null | undefined): boolean {
  if (!printRun) return true
  const denom = printRun.replace(/^\//, '').toLowerCase()
  if (!denom) return true
  const hay = title.toLowerCase()
  return hay.includes(`/${denom}`) || new RegExp(`(?:^|[^0-9])${denom}(?:[^0-9]|$)`).test(hay)
}

function parallelMatches(title: string, parallel: string | null | undefined): boolean {
  const hay = title.toLowerCase().replace(/ray[\s-]?wave/g, 'raywave')
  if (!parallel || /^base$/i.test(parallel)) {
    return !/\b(refractor|raywave|prizm|x-fractor|xfractor|superfractor|gold|orange|red|blue|green|purple|aqua|pink|wave|pulsar|geometric|lava)\b/i.test(hay)
  }
  const needed = tokens(parallel.replace(/ray[\s-]?wave/gi, 'raywave')).filter((token) => token !== 'refractor' || /refractor/i.test(parallel))
  return needed.every((token) => hay.includes(token))
}

function cardNumberMatches(title: string, cardNumber: string | null | undefined): boolean {
  const number = (cardNumber ?? '').replace(/^#/, '').trim().toLowerCase()
  if (!number) return true
  const hay = title.toLowerCase()
  const escaped = number.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(?:#\\s*${escaped}\\b|(?:^|[^a-z0-9])${escaped}(?:[^a-z0-9]|$))`).test(hay)
}

export function saleMatchesCard(title: string, card: SoldCard, grade: 'raw' | 'psa9' | 'psa10' = 'raw'): boolean {
  const hay = title.toLowerCase()
  if (/\b(lot|reprint|reprints|custom|digital|break)\b/i.test(hay)) return false
  const player = (card.playerOrPokemon ?? '').trim().toLowerCase()
  if (player && !player.split(/\s+/).every((part) => hay.includes(part))) return false
  if (!cardNumberMatches(title, card.cardNumber)) return false
  if (card.year && /\b(?:19|20)\d{2}\b/.test(hay) && !hay.includes(card.year)) return false
  if (!hasPrintRun(title, card.printRun)) return false
  if (!parallelMatches(title, card.officialParallel)) return false
  const graded = /\b(psa|bgs|sgc|cgc|tag)\s*\d/i.test(title)
  if (grade === 'raw') return !graded
  if (grade === 'psa10') return /\bpsa\s*10\b/i.test(title)
  return /\bpsa\s*9\b/i.test(title)
}

export function compFromSales(sales: SoldSale[]): SoldComp {
  const prices = sales.map((sale) => sale.price).filter((price) => Number.isFinite(price) && price > 0)
  if (!prices.length) return NO_SALES
  const average = Math.round((prices.reduce((sum, price) => sum + price, 0) / prices.length) * 100) / 100
  return { average, saleCount: prices.length, sourceTag: 'exact', estimationMethod: null }
}

function decode(text: string): string {
  return text
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function parsePrice(text: string): number | null {
  const match = text.replace(/,/g, '').match(/\$?\s*(\d+(?:\.\d{1,2})?)/)
  if (!match) return null
  const price = Number(match[1])
  return Number.isFinite(price) && price > 0 ? price : null
}

export function parseEbaySoldHtml(html: string): SoldSale[] {
  const sales: SoldSale[] = []
  const blocks = html.split(/<li[^>]*(?:s-item|s-card)[^>]*>/i).slice(1)
  for (const block of blocks) {
    const title = decode(block.match(/s-(?:item|card)__title[^>]*>([\s\S]*?)<\/(?:div|span|h3)>/i)?.[1] || '')
    if (!title || /^shop on ebay$/i.test(title)) continue
    const price = parsePrice(decode(block.match(/s-(?:item|card)__price[^>]*>([\s\S]*?)<\/span>/i)?.[1] || ''))
    const href = block.match(/href="(https:\/\/www\.ebay\.com\/itm\/[^"?]+)/i)?.[1] || ''
    const soldAt = decode(block.match(/Sold\s+([A-Za-z]{3}\s+\d{1,2},\s+\d{4})/i)?.[1] || '') || null
    const imageUrl = block.match(/<img[^>]+src="(https:[^"]+)"/i)?.[1] || null
    if (!price || !href) continue
    sales.push({ title, price, soldAt, url: href, platform: 'eBay', imageUrl })
  }
  return sales
}

async function ebayToken(env: EbaySoldEnv): Promise<string | null> {
  if (!env.EBAY_CLIENT_ID || !env.EBAY_CLIENT_SECRET) return null
  try {
    const host = env.EBAY_ENV === 'production' ? 'https://api.ebay.com' : 'https://api.sandbox.ebay.com'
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

async function insightsSales(query: string, env: EbaySoldEnv): Promise<SoldSale[] | null> {
  const token = await ebayToken(env)
  if (!token) return null
  try {
    const host = env.EBAY_ENV === 'production' ? 'https://api.ebay.com' : 'https://api.sandbox.ebay.com'
    const params = new URLSearchParams({ q: query, limit: '50' })
    const response = await fetch(`${host}/buy/marketplace_insights/v1_beta/item_sales/search?${params}`, {
      headers: { Authorization: `Bearer ${token}`, 'X-EBAY-C-MARKETPLACE-ID': 'EBAY_US' },
    })
    if (response.status !== 200) return null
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

async function ebayPageSales(query: string): Promise<{ sales: SoldSale[]; blocked: boolean }> {
  try {
    const response = await fetch(ebaySoldSearchUrl(query), { headers: BROWSER_HEADERS })
    if (!response.ok) return { sales: [], blocked: true }
    const html = await response.text()
    if (/error page \| ebay/i.test(html) || html.length < 2000) return { sales: [], blocked: true }
    return { sales: parseEbaySoldHtml(html), blocked: false }
  } catch {
    return { sales: [], blocked: true }
  }
}

async function xaiListingSales(query: string, env: EbaySoldEnv): Promise<SoldSale[]> {
  if (!env.XAI_API_KEY) return []
  try {
    const result = await callGrok({
      apiKey: env.XAI_API_KEY,
      model: env.RESEARCH_MODEL || env.MODEL || 'grok-4.20-0309-non-reasoning',
      search: true,
      system: 'Find individual sold listings only. Search eBay sold, 130point, and similar sold-listing pages. Return JSON only: {"sales":[{"title":"...","price":1.5,"soldAt":"2026-12-19","url":"https://...","platform":"eBay","imageUrl":null}]}. Each sale must be one real listing with its own URL. Do not return an average, estimate, price guide, or any computed price. If you cannot find a listing URL, omit that sale.',
      text: `Sold listings for: ${query}`,
      format: {
        name: 'sold_listings',
        schema: {
          type: 'object',
          additionalProperties: false,
          required: ['sales'],
          properties: {
            sales: {
              type: 'array',
              items: {
                type: 'object',
                additionalProperties: false,
                required: ['title', 'price', 'soldAt', 'url', 'platform', 'imageUrl'],
                properties: {
                  title: { type: 'string' },
                  price: { type: 'number' },
                  soldAt: { type: ['string', 'null'] },
                  url: { type: 'string' },
                  platform: { type: 'string' },
                  imageUrl: { type: ['string', 'null'] },
                },
              },
            },
          },
        },
      },
    })
    const parsed = JSON.parse(extractJson(result.text) || '{}') as { sales?: SoldSale[] }
    return (parsed.sales ?? []).filter((sale) => sale.title && sale.url?.startsWith('http') && Number.isFinite(sale.price) && sale.price > 0).slice(0, 20)
  } catch {
    return []
  }
}

function qualify(sales: SoldSale[], card: SoldCard, grade: 'raw' | 'psa9' | 'psa10'): SoldSale[] {
  const seen = new Set<string>()
  return sales.filter((sale) => {
    if (!saleMatchesCard(sale.title, card, grade)) return false
    const key = sale.url || `${sale.title}|${sale.price}|${sale.soldAt}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

export async function fetchSoldSales(
  card: SoldCard,
  grade: 'raw' | 'psa9' | 'psa10',
  env: EbaySoldEnv,
): Promise<SoldSale[]> {
  const result = await lookupSoldSales(card, grade, env)
  return result.sales
}

export async function lookupSoldSales(
  card: SoldCard,
  grade: 'raw' | 'psa9' | 'psa10',
  env: EbaySoldEnv,
): Promise<{ sales: SoldSale[]; source: SoldSource }> {
  const query = soldQuery(card, grade)
  const cacheKey = `sold:v2:${grade}:${query}`.toLowerCase()
  const cached = env.SLABORRAW_KV ? await env.SLABORRAW_KV.get(cacheKey) : null
  if (cached) {
    const parsed = JSON.parse(cached) as { sales: SoldSale[]; source: SoldSource }
    if (parsed.sales?.length) return parsed
  }

  const insights = await insightsSales(query, env)
  const insightMatches = insights ? qualify(insights, card, grade) : []
  if (insightMatches.length) {
    const found = { sales: insightMatches, source: 'ebay-insights' as const }
    if (env.SLABORRAW_KV) await env.SLABORRAW_KV.put(cacheKey, JSON.stringify(found), { expirationTtl: 60 * 60 * 6 })
    return found
  }

  const page = await ebayPageSales(query)
  const pageMatches = qualify(page.sales, card, grade)
  if (pageMatches.length) {
    const found = { sales: pageMatches, source: 'ebay-sold-page' as const }
    if (env.SLABORRAW_KV) await env.SLABORRAW_KV.put(cacheKey, JSON.stringify(found), { expirationTtl: 60 * 60 * 6 })
    return found
  }

  if (page.sales.length === 0 || page.blocked) {
    const listed = qualify(await xaiListingSales(query, env), card, grade)
    if (listed.length) {
      const found = { sales: listed, source: 'xai-listings' as const }
      if (env.SLABORRAW_KV) await env.SLABORRAW_KV.put(cacheKey, JSON.stringify(found), { expirationTtl: 60 * 60 * 6 })
      return found
    }
  }

  return { sales: [], source: 'none' }
}

export async function priceFromSoldSales(card: SoldCard, env: EbaySoldEnv) {
  const [rawLookup, psa9Lookup, psa10Lookup] = await Promise.all([
    lookupSoldSales(card, 'raw', env),
    lookupSoldSales(card, 'psa9', env),
    lookupSoldSales(card, 'psa10', env),
  ])
  const rawSales = rawLookup.sales
  const raw = compFromSales(rawSales)
  const psa9 = compFromSales(psa9Lookup.sales)
  const psa10 = compFromSales(psa10Lookup.sales)
  return {
    raw,
    psa9,
    psa10,
    confidence: raw.saleCount >= 2 ? 'high' as const : raw.saleCount === 1 ? 'medium' as const : 'low' as const,
    sourceUrls: [...rawSales, ...psa9Lookup.sales, ...psa10Lookup.sales].map((sale) => sale.url).filter(Boolean).slice(0, 12),
    marketNotes: raw.saleCount ? [`Sold source: ${rawLookup.source}`] : ['No sales found'],
    sales: rawSales,
    source: rawLookup.source,
  }
}
