import { CapacitorHttp } from '@capacitor/core'
import type { CardAnalysis, CardIdentification } from '../types'
import { isNativeApp } from './native'
import {
  compFromSales,
  ebayPageBlocked,
  ebaySoldSearchUrl,
  listingUrlAllowed,
  parseEbaySoldHtml,
  saleMatchesCard,
  soldQuery,
  type SoldSale,
} from '../../worker/src/soldComps'

const CACHE_MS = 6 * 60 * 60 * 1000
const MOBILE_SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'

type Grade = 'raw' | 'psa9' | 'psa10'

function cacheKey(card: CardIdentification, grade: Grade): string {
  return `sold:device:${grade}:${soldQuery(card, grade)}`.toLowerCase()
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
  localStorage.setItem(key, JSON.stringify({ at: Date.now(), sales }))
}

async function fetchGrade(card: CardIdentification, grade: Grade): Promise<SoldSale[] | null> {
  const key = cacheKey(card, grade)
  const cached = readCache(key)
  if (cached) return cached
  const response = await CapacitorHttp.get({
    url: ebaySoldSearchUrl(soldQuery(card, grade)),
    headers: {
      'User-Agent': MOBILE_SAFARI,
      Accept: 'text/html,application/xhtml+xml',
      'Accept-Language': 'en-US,en;q=0.9',
    },
    responseType: 'text',
  })
  const html = typeof response.data === 'string' ? response.data : ''
  if (ebayPageBlocked(response.status, html)) return null
  const sales = parseEbaySoldHtml(html).filter((sale) => listingUrlAllowed(sale.url, sale.platform) && saleMatchesCard(sale.title, card, grade))
  writeCache(key, sales)
  return sales
}

export async function priceOnDevice(card: CardIdentification): Promise<(CardAnalysis['comps'] & { sales: SoldSale[]; source: string }) | null> {
  if (!isNativeApp()) return null
  try {
    const [rawSales, psa9Sales, psa10Sales] = await Promise.all([
      fetchGrade(card, 'raw'),
      fetchGrade(card, 'psa9'),
      fetchGrade(card, 'psa10'),
    ])
    if (!rawSales || !psa9Sales || !psa10Sales) return null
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
  } catch {
    return null
  }
}
