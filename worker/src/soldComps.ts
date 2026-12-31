import { cardQuery } from './prompt'

export interface SoldSale {
  title: string
  price: number
  soldAt: string | null
  url: string
  platform: string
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
  SLABORRAW_KV?: {
    get(key: string): Promise<string | null>
    put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>
  }
}

const NO_SALES: SoldComp = {
  average: null,
  saleCount: 0,
  sourceTag: 'exact',
  estimationMethod: 'No sales found',
}

export function soldQuery(card: SoldCard, grade?: 'raw' | 'psa9' | 'psa10'): string {
  const base = cardQuery(card)
  if (grade === 'psa10') return `${base} PSA 10`.trim()
  if (grade === 'psa9') return `${base} PSA 9`.trim()
  return base
}

function tokens(value: string): string[] {
  return value.toLowerCase().replace(/[^a-z0-9/]+/g, ' ').split(/\s+/).filter(Boolean)
}

function hasPrintRun(title: string, printRun: string | null | undefined): boolean {
  if (!printRun) return true
  const denom = printRun.replace(/^\//, '').toLowerCase()
  if (!denom) return true
  const hay = title.toLowerCase()
  return hay.includes(`/${denom}`) || hay.includes(` ${denom}`) || new RegExp(`\\b${denom}\\b`).test(hay)
}

function parallelMatches(title: string, parallel: string | null | undefined): boolean {
  if (!parallel || /^base$/i.test(parallel)) {
    return !/\b(refractor|raywave|ray wave|prizm|x-fractor|superfractor|gold|orange|red|blue|green|purple|aqua|pink)\b/i.test(title)
      || /\bbase\b/i.test(title)
  }
  const hay = title.toLowerCase().replace(/ray[\s-]?wave/g, 'raywave')
  const needed = tokens(parallel.replace(/ray[\s-]?wave/gi, 'raywave')).filter((token) => token !== 'refractor' || /refractor/i.test(parallel))
  return needed.every((token) => hay.includes(token))
}

export function saleMatchesCard(title: string, card: SoldCard, grade: 'raw' | 'psa9' | 'psa10' = 'raw'): boolean {
  const hay = title.toLowerCase()
  const player = (card.playerOrPokemon ?? '').trim().toLowerCase()
  if (player && !player.split(/\s+/).every((part) => hay.includes(part))) return false
  const number = (card.cardNumber ?? '').replace(/^#/, '').trim().toLowerCase()
  if (number && !hay.includes(number)) return false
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

async function ebayToken(env: EbaySoldEnv): Promise<string | null> {
  if (!env.EBAY_CLIENT_ID || !env.EBAY_CLIENT_SECRET) return null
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
}

export async function fetchSoldSales(card: SoldCard, grade: 'raw' | 'psa9' | 'psa10', env: EbaySoldEnv): Promise<SoldSale[]> {
  const query = soldQuery(card, grade)
  const cacheKey = `sold:v1:${grade}:${query}`.toLowerCase()
  const cached = env.SLABORRAW_KV ? await env.SLABORRAW_KV.get(cacheKey) : null
  if (cached) return JSON.parse(cached) as SoldSale[]
  const token = await ebayToken(env)
  if (!token) return []
  const host = env.EBAY_ENV === 'production' ? 'https://api.ebay.com' : 'https://api.sandbox.ebay.com'
  const params = new URLSearchParams({ q: query, limit: '50' })
  const response = await fetch(`${host}/buy/marketplace_insights/v1_beta/item_sales/search?${params}`, {
    headers: { Authorization: `Bearer ${token}`, 'X-EBAY-C-MARKETPLACE-ID': 'EBAY_US' },
  })
  if (!response.ok) return []
  const data = (await response.json()) as {
    itemSales?: Array<{ title?: string; lastSoldPrice?: { value?: string }; lastSoldDate?: string; itemWebUrl?: string }>
  }
  const sales = (data.itemSales ?? [])
    .map((item) => ({
      title: item.title || query,
      price: item.lastSoldPrice?.value ? Number(item.lastSoldPrice.value) : NaN,
      soldAt: item.lastSoldDate ?? null,
      url: item.itemWebUrl || '',
      platform: 'eBay',
    }))
    .filter((sale) => Number.isFinite(sale.price) && sale.price > 0 && saleMatchesCard(sale.title, card, grade))
  if (env.SLABORRAW_KV && sales.length) {
    await env.SLABORRAW_KV.put(cacheKey, JSON.stringify(sales), { expirationTtl: 60 * 60 * 6 })
  }
  return sales
}

export async function priceFromSoldSales(card: SoldCard, env: EbaySoldEnv) {
  const [rawSales, psa9Sales, psa10Sales] = await Promise.all([
    fetchSoldSales(card, 'raw', env),
    fetchSoldSales(card, 'psa9', env),
    fetchSoldSales(card, 'psa10', env),
  ])
  const raw = compFromSales(rawSales)
  const psa9 = compFromSales(psa9Sales)
  const psa10 = compFromSales(psa10Sales)
  return {
    raw,
    psa9,
    psa10,
    confidence: raw.saleCount >= 2 ? 'high' as const : raw.saleCount === 1 ? 'medium' as const : 'low' as const,
    sourceUrls: [...rawSales, ...psa9Sales, ...psa10Sales].map((sale) => sale.url).filter(Boolean).slice(0, 12),
    marketNotes: raw.saleCount ? [] : ['No sales found'],
    sales: rawSales,
  }
}
