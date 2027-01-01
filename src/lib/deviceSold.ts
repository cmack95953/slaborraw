import { CapacitorHttp, registerPlugin } from '@capacitor/core'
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
  soldQueryVariants,
  sortRecentSales,
  type SoldSale,
} from '../../worker/src/soldComps'

const CACHE_MS = 6 * 60 * 60 * 1000
const MOBILE_SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'

type Grade = 'raw' | 'psa9' | 'psa10'

interface EbayPagePlugin {
  load(options: { url: string; timeoutMs?: number }): Promise<{ html: string; status: number; url: string; timedOut: boolean }>
}

const EbayPage = registerPlugin<EbayPagePlugin>('EbayPage')

export interface PricingAttempt {
  via: 'device eBay' | 'device eBay (Safari view)' | 'cache'
  query: string
  status: number | null
  challenged: boolean
  parsed: number
  matched: number
  error?: string
}

export interface PricingDebugGrade {
  grade: Grade
  url: string
  status: number | null
  parsed: number
  kept: Array<{ title: string; price: number }>
  rejected: Array<{ title: string; reason: string }>
  error?: string
  attempts?: PricingAttempt[]
}

export interface WorkerPricingDebug {
  grade: Grade
  queries: string[]
  attempts: Array<{ query: string; returned: number; kept: number }>
  cached: boolean
  source: string
}

export interface PricingDebug {
  source: string
  grades: PricingDebugGrade[]
  worker?: WorkerPricingDebug[]
  at?: number
}

let lastDebug: PricingDebug | null = null
const debugListeners = new Set<() => void>()

export function readPricingDebug(): PricingDebug | null {
  return lastDebug
}

export function subscribePricingDebug(listener: () => void): () => void {
  debugListeners.add(listener)
  return () => {
    debugListeners.delete(listener)
  }
}

function publishDebug(debug: PricingDebug) {
  lastDebug = { ...debug, at: Date.now() }
  for (const listener of debugListeners) listener()
}

export function deviceDebugGrades(): PricingDebugGrade[] | undefined {
  return lastDebug?.source === 'device eBay' ? lastDebug.grades : undefined
}

export function recordWorkerPricingDebug(
  card: CardIdentification,
  sales: SoldSale[],
  source: string,
  worker?: WorkerPricingDebug[],
  deviceGrades?: PricingDebugGrade[],
) {
  publishDebug({
    source: source || 'worker',
    grades: deviceGrades ?? [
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
    worker,
  })
}

function cacheKey(card: CardIdentification, grade: Grade): string {
  return ('sold:device:v5:' + grade + ':' + soldQuery(card, grade)).toLowerCase()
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

interface PageResult {
  status: number | null
  html: string
  error?: string
}

async function fetchWithHttp(url: string): Promise<PageResult> {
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
    return { status: response.status, html }
  } catch (error) {
    return { status: null, html: '', error: error instanceof Error ? error.message : 'fetch failed' }
  }
}

let webViewUnavailable = false

async function fetchWithWebView(url: string): Promise<PageResult | null> {
  if (webViewUnavailable) return null
  try {
    const result = await EbayPage.load({ url, timeoutMs: 15000 })
    return { status: result.status || null, html: result.html ?? '' }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (/not implemented|unavailable|not found/i.test(message)) webViewUnavailable = true
    return { status: null, html: '', error: 'Safari view: ' + message }
  }
}

function challenged(page: PageResult): boolean {
  if (page.error) return false
  return ebayPageBlocked(page.status ?? 0, page.html)
}

function collect(html: string, card: CardIdentification, grade: Grade, debug: PricingDebugGrade): { parsed: number; kept: SoldSale[] } {
  const parsed = parseEbaySoldHtml(html)
  const kept: SoldSale[] = []
  for (const sale of parsed) {
    if (!listingUrlAllowed(sale.url, sale.platform)) {
      debug.rejected.push({ title: sale.title, reason: 'url' })
      continue
    }
    const reason = saleRejectReason(sale.title, card, grade)
    if (reason) debug.rejected.push({ title: sale.title, reason })
    else kept.push(sale)
  }
  return { parsed: parsed.length, kept }
}

async function fetchGrade(card: CardIdentification, grade: Grade): Promise<{ sales: SoldSale[] | null; debug: PricingDebugGrade }> {
  const queries = soldQueryVariants(card, grade)
  const debug: PricingDebugGrade = { grade, url: ebaySoldSearchUrl(queries[0]!), status: null, parsed: 0, kept: [], rejected: [], attempts: [] }
  const cached = readCache(cacheKey(card, grade))
  if (cached) {
    debug.kept = cached.map((sale) => ({ title: sale.title, price: sale.price }))
    debug.parsed = cached.length
    debug.attempts!.push({ via: 'cache', query: queries[0]!, status: null, challenged: false, parsed: cached.length, matched: cached.length })
    return { sales: cached, debug }
  }
  let reached = false
  const found: SoldSale[] = []
  // Try each query form. Plain HTTP first; if eBay challenges it, load the same page in a hidden Safari view.
  for (const query of queries) {
    const url = ebaySoldSearchUrl(query)
    let page: PageResult = { status: null, html: '' }
    let blocked = true
    const view = await fetchWithWebView(url)
    if (view) {
      const viewChallenged = challenged(view)
      debug.attempts!.push({ via: 'device eBay (Safari view)', query, status: view.status, challenged: viewChallenged, parsed: 0, matched: 0, error: view.error })
      if (!view.error && !viewChallenged) {
        page = view
        blocked = false
      } else {
        page = view
      }
    }
    if (blocked) {
      page = await fetchWithHttp(url)
      const httpChallenged = challenged(page)
      debug.attempts!.push({ via: 'device eBay', query, status: page.status, challenged: httpChallenged, parsed: 0, matched: 0, error: page.error })
      blocked = Boolean(page.error) || httpChallenged
    }
    if (blocked) {
      debug.status = page.status
      debug.error = page.error ?? ('blocked or challenged (HTTP ' + page.status + ')')
      await delay(200)
      continue
    }
    reached = true
    const result = collect(page.html, card, grade, debug)
    const attempt = debug.attempts![debug.attempts!.length - 1]!
    attempt.parsed = result.parsed
    attempt.matched = result.kept.length
    debug.status = page.status
    debug.parsed += result.parsed
    found.push(...result.kept)
    if (found.length >= 2) break
    await delay(200)
  }
  const seen = new Set<string>()
  const unique = found.filter((sale) => {
    const key = sale.url.match(/\/itm\/(?:[^/?#]+\/)?(\d+)/)?.[1] ?? sale.url
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  const recent = sortRecentSales(unique).slice(0, 5)
  debug.kept = recent.map((sale) => ({ title: sale.title, price: sale.price }))
  if (recent.length) {
    debug.error = undefined
    writeCache(cacheKey(card, grade), recent)
    return { sales: recent, debug }
  }
  return { sales: reached ? [] : null, debug }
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
  publishDebug({ source: 'device eBay', grades: grades.map((item) => item.debug) })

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
