import { CapacitorHttp } from '@capacitor/core'
import type { CardAnalysis, CardIdentification } from '../types'
import { isNativeApp } from './native'
import {
  compFromSales,
  ebayPageBlocked,
  ebaySoldSearchUrl,
  listingUrlAllowed,
  parseEbaySoldHtml,
  saleRejectReason,
  soldQuery,
  sortRecentSales,
  type SoldSale,
} from '../../worker/src/soldComps'

const CACHE_MS = 6 * 60 * 60 * 1000
const MOBILE_SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'

type Grade = 'raw' | 'psa9' | 'psa10'

export interface PricingDebugGrade {
  grade: Grade
  url: string
  status: number | null
  parsed: number
  kept: Array<{ title: string; price: number }>
  rejected: Array<{ title: string; reason: string }>
  error?: string
}

export interface PricingDebug {
  source: string
  grades: PricingDebugGrade[]
}

let lastDebug: PricingDebug | null = null

export function readPricingDebug(): PricingDebug | null {
  return lastDebug
}

export function recordWorkerPricingDebug(card: CardIdentification, sales: SoldSale[], source: string) {
  lastDebug = {
    source: source || 'worker',
    grades: [
      {
        grade: 'raw',
        url: ebaySoldSearchUrl(soldQuery(card, 'raw')),
        status: sales.length ? 200 : null,
        parsed: sales.length,
        kept: sales.map((sale) => ({ title: sale.title, price: sale.price })),
        rejected: [],
        error: sales.length ? undefined : 'No sales found from worker search',
      },
    ],
  }
}

function cacheKey(card: CardIdentification, grade: Grade): string {
  return `sold:device:v4:${grade}:${soldQuery(card, grade)}`.toLowerCase()
}

function readCache(key: string): SoldSale[] | null {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { at: number; sales: SoldSale[] }
    if (!parsed.sales?.length || Date.now() - parsed.at > CACHE_MS) return null
    return parsed.sales
  } catch {
    return null
  }
}

function writeCache(key: string, sales: SoldSale[]) {
  if (!sales.length) return
  try {
    localStorage.setItem(key, JSON.stringify({ at: Date.now(), sales }))
  } catch {
    // Ignore storage quota issues.
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function fetchGrade(card: CardIdentification, grade: Grade): Promise<{ sales: SoldSale[] | null; debug: PricingDebugGrade }> {
  const url = ebaySoldSearchUrl(soldQuery(card, grade))
  const debug: PricingDebugGrade = { grade, url, status: null, parsed: 0, kept: [], rejected: [] }
  const cached = readCache(cacheKey(card, grade))
  if (cached) {
    debug.kept = cached.map((sale) => ({ title: sale.title, price: sale.price }))
    debug.parsed = cached.length
    return { sales: cached, debug }
  }
  try {
    const response = await CapacitorHttp.get({
      url,
      headers: {
        'User-Agent': MOBILE_SAFARI,
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      responseType: 'text',
    })
    debug.status = response.status
    const html = typeof response.data === 'string' ? response.data : JSON.stringify(response.data ?? '')
    if (ebayPageBlocked(response.status, html)) {
      debug.error = `blocked or challenged (HTTP ${response.status})`
      return { sales: null, debug }
    }
    const parsed = parseEbaySoldHtml(html)
    debug.parsed = parsed.length
    const kept: SoldSale[] = []
    for (const sale of parsed) {
      if (!listingUrlAllowed(sale.url, sale.platform)) {
        debug.rejected.push({ title: sale.title, reason: 'url' })
        continue
      }
      const reason = saleRejectReason(sale.title, card, grade)
      if (reason) debug.rejected.push({ title: sale.title, reason })
      else {
        kept.push(sale)
        debug.kept.push({ title: sale.title, price: sale.price })
      }
    }
    const recent = sortRecentSales(kept).slice(0, 5)
    writeCache(cacheKey(card, grade), recent)
    return { sales: recent, debug }
  } catch (error) {
    debug.error = error instanceof Error ? error.message : 'fetch failed'
    return { sales: null, debug }
  }
}

export async function priceOnDevice(card: CardIdentification): Promise<(CardAnalysis['comps'] & { sales: SoldSale[]; source: string }) | null> {
  if (!isNativeApp()) return null
  // Fetch sequentially with a small pause so eBay doesn't rate-limit a 3-request burst from the phone.
  const rawRes = await fetchGrade(card, 'raw')
  await delay(150)
  const psa9Res = await fetchGrade(card, 'psa9')
  await delay(150)
  const psa10Res = await fetchGrade(card, 'psa10')
  const grades = [rawRes, psa9Res, psa10Res]
  lastDebug = { source: 'device', grades: grades.map((item) => item.debug) }

  // Keep any grade that succeeded; never discard valid raw sales because psa9/psa10 got challenged.
  const rawSales = rawRes.sales ?? []
  const psa9Sales = psa9Res.sales ?? []
  const psa10Sales = psa10Res.sales ?? []
  if (!rawSales.length && !psa9Sales.length && !psa10Sales.length) return null

  const raw = compFromSales(rawSales)
  return {
    raw,
    psa9: compFromSales(psa9Sales),
    psa10: compFromSales(psa10Sales),
    confidence: raw.saleCount >= 2 ? 'high' : raw.saleCount === 1 ? 'medium' : 'low',
    sourceUrls: [...rawSales, ...psa9Sales, ...psa10Sales].map((sale) => sale.url).slice(0, 12),
    marketNotes: raw.saleCount ? ['eBay sold'] : ['No sales found'],
    sales: rawSales,
    source: 'eBay sold',
  }
}
