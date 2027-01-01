import { CapacitorHttp, registerPlugin } from '@capacitor/core'
import { ebayPageBlocked, ebaySoldSearchUrl, parseEbaySoldHtml, soldQuery, soldQueryVariants, type SoldSale } from '../../../worker/src/soldComps'
import { buildDeal, MIN_COMP_SALES, type OpportunityDeal } from '../../../worker/src/opportunityDeals'
import { cardIdentityKey, soldGradeArg, soldSearchGradeSuffix, type ParsedListingCard } from '../../../worker/src/opportunityParse'
import { isNativeApp } from '../native'
import type { OpportunityScanResult } from '../../../worker/src/opportunities'

const MOBILE_SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
const SOLD_CACHE_MS = 6 * 60 * 60 * 1000

interface EbayPagePlugin {
  load(options: { url: string; timeoutMs?: number }): Promise<{ html: string; status: number; url: string; timedOut: boolean }>
}

const EbayPage = registerPlugin<EbayPagePlugin>('EbayPage')

let challengedUntil = 0

export function deviceEbayChallenged(now = Date.now()): boolean {
  return now < challengedUntil
}

function markChallenged() {
  challengedUntil = Date.now() + 10 * 60 * 1000
}

async function fetchHtml(url: string): Promise<{ html: string; blocked: boolean; error: string | null }> {
  if (deviceEbayChallenged()) return { html: '', blocked: true, error: 'eBay challenged the phone fetch' }
  try {
    const view = await EbayPage.load({ url, timeoutMs: 15000 })
    const html = view.html ?? ''
    if (!ebayPageBlocked(view.status || 0, html)) return { html, blocked: false, error: null }
  } catch {
    // Fall through to native HTTP.
  }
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
    markChallenged()
    return { html, blocked: true, error: 'eBay challenged the phone fetch' }
  } catch (error) {
    markChallenged()
    return { html: '', blocked: true, error: error instanceof Error ? error.message : 'Phone eBay fetch failed' }
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function soldCacheKey(card: ParsedListingCard): string {
  return `opp-sold:device:v1:${cardIdentityKey(card)}`
}

function readSoldCache(card: ParsedListingCard): SoldSale[] | null {
  try {
    const raw = localStorage.getItem(soldCacheKey(card))
    if (!raw) return null
    const parsed = JSON.parse(raw) as { at: number; sales: SoldSale[] }
    if (!parsed.sales?.length || Date.now() - parsed.at > SOLD_CACHE_MS) return null
    return parsed.sales
  } catch {
    return null
  }
}

function writeSoldCache(card: ParsedListingCard, sales: SoldSale[]) {
  if (!sales.length) return
  try {
    localStorage.setItem(soldCacheKey(card), JSON.stringify({ at: Date.now(), sales }))
  } catch {
    // Ignore quota issues.
  }
}

async function soldForCard(card: ParsedListingCard): Promise<{ sales: SoldSale[]; blocked: boolean; error: string | null }> {
  const cached = readSoldCache(card)
  if (cached) return { sales: cached, blocked: false, error: null }
  const grade = soldGradeArg(card)
  const queries = grade === 'raw' || grade === 'psa9' || grade === 'psa10'
    ? soldQueryVariants(card, grade)
    : [`${soldQuery(card)} ${soldSearchGradeSuffix(card)}`.trim()]
  const sales: SoldSale[] = []
  for (const query of queries.slice(0, 2)) {
    const page = await fetchHtml(ebaySoldSearchUrl(query))
    if (page.blocked) return { sales, blocked: true, error: page.error }
    sales.push(...parseEbaySoldHtml(page.html))
    if (sales.length >= MIN_COMP_SALES) break
    await delay(400)
  }
  writeSoldCache(card, sales)
  return { sales, blocked: false, error: null }
}

export async function completeSoldOnDevice(
  result: OpportunityScanResult,
): Promise<OpportunityScanResult> {
  if (!isNativeApp() || result.fallback !== 'sold' || !result.pending.length) return result
  const salesByKey = new Map<string, SoldSale[]>()
  let blocked = false
  let error: string | null = null
  for (const item of result.pending) {
    const key = cardIdentityKey(item.card)
    if (salesByKey.has(key)) continue
    const sold = await soldForCard(item.card)
    if (sold.blocked) {
      blocked = true
      error = sold.error
      break
    }
    salesByKey.set(key, sold.sales)
    await delay(400)
  }

  const deals: OpportunityDeal[] = [...result.deals]
  for (const item of result.pending) {
    const sales = salesByKey.get(cardIdentityKey(item.card)) ?? []
    const deal = buildDeal({ listing: item.listing, card: item.card, sport: result.sport, sales })
    if (deal && !deals.some((existing) => existing.id === deal.id)) deals.push(deal)
  }

  return {
    ...result,
    deals,
    fallback: null,
    pending: [],
    reason: deals.length
      ? null
      : blocked
        ? (error || 'eBay challenged the phone sold-page fetch. Wait a few minutes, then refresh.')
        : 'No listing was at least 20% under 2 or more exact sales from the last 180 days.',
  }
}

