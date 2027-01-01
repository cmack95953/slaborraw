import type { SoldSale } from './soldComps'
import { soldGradeArg, type ParsedListingCard } from './opportunityParse'

/**
 * Fanatics Collect public sales history (sales-history.fanaticscollect.com).
 * Real completed sales with title, sold price and sold date. Used for Deals comps because
 * eBay Marketplace Insights is not granted to this keyset and eBay sold pages block the Worker.
 */
const FANATICS_SALES_URL = 'https://sales-history.api.fanaticscollect.com/sales-history/api/v1/pub/sales'
const PAGE_SIZE = 50
const MAX_PAGES = 1
const WINDOW_DAYS = 180

export interface FanaticsSalesResult {
  sales: SoldSale[]
  ok: boolean
  error: string | null
}

interface FanaticsRecord {
  id?: string
  title?: string
  purchasePrice?: string | number
  soldDate?: string
  gradingService?: string
  grade?: number | string | null
  mediumImage1?: string
  isComplete?: boolean
}

/** "2026-12-27T13:57:27.000 PST" -> ISO. Fanatics stamps are Pacific time. */
export function fanaticsSoldAt(value: string | undefined): string | null {
  if (!value) return null
  const m = value.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}:\d{2})(?:\.\d+)?\s*([A-Z]{2,4})?/)
  if (!m) {
    const parsed = Date.parse(value)
    return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null
  }
  const zone = (m[3] || 'PST').toUpperCase()
  const offset = zone === 'PDT' ? '-07:00' : zone === 'UTC' || zone === 'GMT' ? 'Z' : '-08:00'
  const parsed = Date.parse(`${m[1]}T${m[2]}${offset}`)
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null
}

function gradeText(record: FanaticsRecord): string {
  const grader = (record.gradingService || '').trim()
  if (!grader) return ''
  const raw = record.grade
  if (raw == null || raw === '') return grader
  const grade = String(raw).replace(/\.0$/, '')
  return `${grader} ${grade}`
}

export function fanaticsRecordToSale(record: FanaticsRecord): SoldSale | null {
  const title = (record.title || '').trim()
  const price = Number(record.purchasePrice)
  if (!title || !record.id || !Number.isFinite(price) || price <= 0) return null
  if (record.isComplete === false) return null
  let fullTitle = title
  const grade = gradeText(record)
  if (grade) {
    const grader = grade.split(/\s+/)[0]!
    const num = grade.split(/\s+/)[1]
    const present = num
      ? new RegExp(`\\b${grader.replace('/', '\\/')}\\s*${num.replace('.', '\\.')}\\b`, 'i').test(title)
      : new RegExp(`\\b${grader}\\b`, 'i').test(title)
    if (!present) fullTitle = `${title} ${grade}`
  }
  return {
    title: fullTitle,
    price,
    soldAt: fanaticsSoldAt(record.soldDate),
    url: `https://sales-history.fanaticscollect.com/items/${encodeURIComponent(record.id)}`,
    platform: 'Fanatics Collect',
    imageUrl: record.mediumImage1 ?? null,
  }
}

function gradingFilter(card: ParsedListingCard): string | null {
  const grade = soldGradeArg(card)
  if (grade === 'raw') return 'ungraded'
  if (grade === 'psa9' || grade === 'psa10') return 'PSA'
  if (typeof grade === 'object' && grade.grader) return grade.grader.toUpperCase()
  return null
}

export function fanaticsQueries(card: ParsedListingCard): string[] {
  const player = card.playerOrPokemon
  const set = (card.setName || '').replace(/\s+(football|baseball|basketball)$/i, '')
  const parallel = card.officialParallel ?? ''
  const number = (card.cardNumber || '').replace(/^#/, '')
  const queries = [
    [player, set, parallel, number],
    [player, set, parallel],
    [player, set],
  ].map((parts) => parts.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim())
  return [...new Set(queries.filter(Boolean))]
}

async function fetchPage(title: string, grading: string | null, page: number): Promise<{ records: FanaticsRecord[]; totalPages: number } | null> {
  const params = new URLSearchParams({ title, page: String(page), size: String(PAGE_SIZE), sort: 'soldDate,desc' })
  if (grading) params.set('gradingService', grading)
  try {
    const response = await fetch(`${FANATICS_SALES_URL}?${params}`, {
      headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0 (compatible; SlabOrRaw)' },
    })
    if (!response.ok) return null
    const data = (await response.json()) as { _embedded?: { SalesRecords?: FanaticsRecord[] }; page?: { totalPages?: number } }
    return { records: data._embedded?.SalesRecords ?? [], totalPages: data.page?.totalPages ?? 0 }
  } catch {
    return null
  }
}

export interface FetchBudget {
  used: number
  max: number
}

export async function lookupFanaticsSales(card: ParsedListingCard, budget?: FetchBudget): Promise<FanaticsSalesResult> {
  const grading = gradingFilter(card)
  const cutoff = Date.now() - WINDOW_DAYS * 24 * 60 * 60 * 1000
  let anyOk = false
  const sales: SoldSale[] = []
  const seen = new Set<string>()
  for (const query of fanaticsQueries(card)) {
    let gotAny = false
    for (let page = 0; page < MAX_PAGES; page++) {
      if (budget && budget.used >= budget.max) return { sales, ok: anyOk, error: anyOk ? null : 'Sold lookup budget used up for this scan.' }
      if (budget) budget.used += 1
      const result = await fetchPage(query, grading, page)
      if (!result) break
      anyOk = true
      if (result.records.length) gotAny = true
      let olderThanWindow = false
      for (const record of result.records) {
        const sale = fanaticsRecordToSale(record)
        if (!sale) continue
        const at = sale.soldAt ? Date.parse(sale.soldAt) : 0
        if (at && at < cutoff) olderThanWindow = true
        if (seen.has(sale.url)) continue
        seen.add(sale.url)
        sales.push(sale)
      }
      if (olderThanWindow || page + 1 >= result.totalPages) break
    }
    if (gotAny) break
  }
  return { sales, ok: anyOk, error: anyOk ? null : 'Fanatics Collect sales history did not respond.' }
}
