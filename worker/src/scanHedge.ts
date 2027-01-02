import { hedgePost, hedgeComps, hedgeCompsByCert, searchHedgeCatalog, type CardHedgeEnv, type HedgeCard } from './cardHedge'
import { openHedgeBudget, type HedgeBudget, type HedgeLimitEnv } from './hedgeLimit'
import type { CardAnalysis } from './schema'
import { salesInWindow, averageSales, MIN_COMP_SALES } from './opportunityDeals'
import type { SoldSale } from './soldComps'

export interface ScanEnv extends CardHedgeEnv, HedgeLimitEnv {}

interface ImageCard {
  card_id: string
  description?: string | null
  player?: string | null
  set?: string | null
  number?: string | null
  variant?: string | null
  image?: string | null
  category?: string | null
  rookie?: boolean
  similarity?: string
  confidence?: number
}

export interface ScanCandidate {
  label: string
  year: string
  manufacturer: string
  setName: string
  subsetInsert: string | null
  cardNumber: string
  officialParallel: string | null
  printRun: string | null
  cardId: string
  imageUrl: string | null
  player: string
  description: string
  sportOrCategory: CardAnalysis['identification']['sportOrCategory']
}

const UNSUPPORTED_CERT = new Set(['TAG', 'ACE', 'AGS'])

function yearOf(text: string): string {
  return text.match(/\b((?:19|20)\d{2})\b/)?.[1] ?? ''
}

export function sportOfCategory(category: string | null | undefined): CardAnalysis['identification']['sportOrCategory'] {
  const c = (category ?? '').toLowerCase()
  if (c.includes('pokemon') || c.includes('pokémon')) return 'Pokemon'
  if (c.includes('football')) return 'Football'
  if (c.includes('basketball')) return 'Basketball'
  if (c.includes('baseball')) return 'Baseball'
  if (c.includes('hockey')) return 'Hockey'
  if (c.includes('soccer')) return 'Soccer'
  return 'Other'
}

function parallelOf(card: Pick<ImageCard, 'variant'>): string | null {
  const variant = (card.variant ?? '').trim()
  if (!variant || /^base$/i.test(variant)) return null
  return variant
}

export function hedgeCardToCandidate(card: ImageCard | HedgeCard): ScanCandidate {
  const set = (card.set ?? '').trim()
  const description = (card.description ?? '').trim()
  const parallel = parallelOf(card)
  const number = (card.number ?? '').replace(/^#/, '').trim()
  const player = (card.player ?? '').trim()
  const baseLabel = description || [player, set].filter(Boolean).join(' ')
  const label = [
    baseLabel,
    parallel && !baseLabel.toLowerCase().includes(parallel.toLowerCase()) ? parallel : '',
    number && !baseLabel.toLowerCase().includes('#' + number.toLowerCase()) ? '#' + number : '',
  ]
    .filter(Boolean)
    .join(' · ')
  return {
    label,
    year: yearOf(set) || yearOf(description),
    manufacturer: '',
    setName: set,
    subsetInsert: null,
    cardNumber: number,
    officialParallel: parallel,
    printRun: null,
    cardId: card.card_id,
    imageUrl: card.image ?? null,
    player,
    description,
    sportOrCategory: sportOfCategory(card.category),
  }
}

function dedupe(cards: ImageCard[]): ImageCard[] {
  const seen = new Set<string>()
  const out: ImageCard[] = []
  for (const card of cards) {
    if (!card?.card_id || seen.has(card.card_id)) continue
    seen.add(card.card_id)
    out.push(card)
  }
  return out
}

async function call<T>(budget: HedgeBudget, env: ScanEnv, path: string, body: unknown, ocr = false) {
  if (!budget.take(ocr)) {
    budget.markScanWaiting()
    return { ok: false, status: 0, data: null as T | null, rateLimited: true, retryAfter: null, skipped: true }
  }
  const res = await hedgePost<T>(env, path, body)
  if (res.rateLimited) budget.block(res.retryAfter)
  return { ...res, skipped: false }
}

export interface IdentifyOutcome {
  identification: CardAnalysis['identification'] | null
  calls: number
  error: string | null
  via: string
}

function blankIdentification(): CardAnalysis['identification'] {
  return {
    year: '',
    manufacturer: '',
    setName: '',
    subsetInsert: null,
    cardNumber: '',
    playerOrPokemon: '',
    officialParallel: null,
    printRun: null,
    sportOrCategory: 'Other',
    language: null,
    rarityArtType: null,
    isRookie: false,
    confidence: 'low',
    alternatives: [],
    slabbed: false,
    grader: null,
    grade: null,
    certNumber: null,
    isAuto: false,
    autoType: null,
    isRelic: false,
    relicType: null,
    serial: null,
    variants: [],
    needsBack: false,
    backReason: null,
    setConfidence: 'low',
    verificationSources: [],
    team: '',
    uniformLevel: 'unknown',
    manualVerified: false,
    candidateSets: [],
  }
}

function applyCandidate(id: CardAnalysis['identification'], candidate: ScanCandidate) {
  id.year = candidate.year
  id.setName = candidate.setName
  id.cardNumber = candidate.cardNumber
  id.playerOrPokemon = candidate.player || candidate.description
  id.officialParallel = candidate.officialParallel
  id.sportOrCategory = candidate.sportOrCategory
  id.hedgeCardId = candidate.cardId
}

function graderName(value: string | null | undefined): CardAnalysis['identification']['grader'] {
  const g = (value ?? '').toUpperCase()
  if (g.includes('PSA')) return 'PSA'
  if (g.includes('BGS') || g.includes('BECKETT')) return 'BGS'
  if (g.includes('SGC')) return 'SGC'
  if (g.includes('CGC')) return 'CGC'
  if (g.includes('TAG')) return 'TAG'
  return value ? 'other' : null
}

/**
 * Identify a scanned card using Card Hedge official image endpoints only.
 * Never uses price fields returned by image endpoints.
 */
export async function identifyScan(env: ScanEnv, image: string, slabMode: boolean): Promise<IdentifyOutcome> {
  if (!env.CARDHEDGER_API_KEY) {
    return { identification: null, calls: 0, error: 'Worker is missing CARDHEDGER_API_KEY', via: 'config' }
  }
  const budget = await openHedgeBudget(env, 'scan')
  const id = blankIdentification()
  let calls = 0
  let via = ''
  const candidates: ScanCandidate[] = []

  if (slabMode) {
    calls += 1
    const ocr = await call<{
      cert_info?: { grader?: string; cert?: string; grade?: string }
      card?: ImageCard | null
      error?: string | null
    }>(budget, env, '/v1/cards/details-by-cert-ocr', { image_base64: image }, true)
    const grader = (ocr.data?.cert_info?.grader ?? '').toUpperCase()
    const unsupported = [...UNSUPPORTED_CERT].some((g) => grader.includes(g))
    if (ocr.data?.cert_info?.cert) {
      id.slabbed = true
      id.grader = graderName(ocr.data.cert_info.grader)
      id.grade = ocr.data.cert_info.grade ?? null
      id.certNumber = ocr.data.cert_info.cert
      id.hedgeCert = ocr.data.cert_info.cert
      id.hedgeGrader = ocr.data.cert_info.grader ?? null
    }
    if (ocr.ok && ocr.data?.card?.card_id && !unsupported) {
      candidates.push(hedgeCardToCandidate(ocr.data.card))
      via = 'cert-ocr'
    }
  }

  // Always fetch image-match when we don't yet have candidates (raw cards, or slabs where cert OCR failed/unsupported).
  if (!candidates.length) {
    calls += 1
    const match = await call<{ best_match?: ImageCard | null; candidates?: ImageCard[] }>(
      budget,
      env,
      '/v1/cards/image-match',
      { image_base64: image, k: 10 },
    )
    if (match.rateLimited && !match.data) {
      await budget.save()
      return {
        identification: null,
        calls,
        error: match.skipped ? 'Card Hedge is busy. Try again in a moment.' : 'Card Hedge rate limit reached. Try again shortly.',
        via: 'rate-limit',
      }
    }
    const ranked: ImageCard[] = []
    if (match.data?.best_match?.card_id) ranked.push(match.data.best_match)
    ranked.push(...(match.data?.candidates ?? []))
    let cards = dedupe(ranked)
    via = via || 'image-match'
    if (!cards.length) {
      calls += 1
      const search = await call<{ results?: Array<{ card_data?: ImageCard | null }> }>(
        budget,
        env,
        '/v1/cards/image-search',
        { image_base64: image, k: 10 },
      )
      cards = dedupe((search.data?.results ?? []).map((r) => r.card_data).filter((c): c is ImageCard => Boolean(c?.card_id)))
      via = 'image-search'
      if (search.rateLimited && !cards.length) {
        await budget.save()
        return { identification: null, calls, error: 'Card Hedge rate limit reached. Try again shortly.', via: 'rate-limit' }
      }
    }
    for (const card of cards.slice(0, 6)) candidates.push(hedgeCardToCandidate(card))
  }

  await budget.save()
  if (!candidates.length) return { identification: null, calls, error: 'Could not identify this card. Tap Change to search.', via }

  const top = candidates[0]!
  applyCandidate(id, top)
  id.candidateSets = candidates
  id.confidence = 'low'
  id.setConfidence = 'low'
  id.verificationSources = ['Card Hedge ' + via]
  id.manualVerified = false
  return { identification: id, calls, error: null, via }
}

function gradeLabel(id: CardAnalysis['identification']): string {
  if (!id.slabbed) return 'Raw'
  const grader = id.grader && id.grader !== 'other' ? id.grader : ''
  const grade = (id.grade ?? '').replace(/\.0$/, '')
  return [grader, grade].filter(Boolean).join(' ').trim() || 'Raw'
}

function emptyComp() {
  return { average: null, saleCount: 0, sourceTag: 'exact' as const, estimationMethod: 'No sales found' }
}

function compFrom(sales: SoldSale[]) {
  if (sales.length < MIN_COMP_SALES) return emptyComp()
  return { average: averageSales(sales), saleCount: sales.length, sourceTag: 'exact' as const, estimationMethod: null }
}

async function resolveCardId(budget: HedgeBudget, env: ScanEnv, id: CardAnalysis['identification']): Promise<string | null> {
  if (id.hedgeCardId) return id.hedgeCardId
  const query = [id.year, id.manufacturer, id.setName, id.playerOrPokemon, id.officialParallel, id.cardNumber].filter(Boolean).join(' ').trim()
  if (!query) return null
  if (!budget.take(false)) return null
  const cat = id.sportOrCategory && id.sportOrCategory !== 'Other' ? id.sportOrCategory : undefined
  const res = await searchHedgeCatalog(env, query, cat, 10)
  if (res.rateLimited) {
    budget.block(res.retryAfter)
    return null
  }
  const cards = res.data?.cards ?? []
  if (!cards.length) return null
  const wantNum = (id.cardNumber || '').replace(/^#/, '').split('/')[0]!.toLowerCase()
  const wantPar = (id.officialParallel || '').toLowerCase()
  const exact = cards.find((c) => {
    const cNum = (c.number || '').replace(/^#/, '').split('/')[0]!.toLowerCase()
    const cVar = (c.variant || '').toLowerCase()
    const numOk = !wantNum || cNum === wantNum
    const parOk = !wantPar ? (!cVar || cVar === 'base') : cVar.includes(wantPar) || (c.description || '').toLowerCase().includes(wantPar)
    return numOk && parOk
  })
  return (exact ?? cards[0])?.card_id ?? null
}

/**
 * Fetch real sales (min 2 sales within 180 days) from Card Hedge for Raw, PSA 9 and PSA 10
 * (plus the slab's own grade when different). Never estimates.
 */
export async function priceConfirmedScan(env: ScanEnv, identification: CardAnalysis['identification']) {
  const budget = await openHedgeBudget(env, 'scan')
  const now = Date.now()
  const cardId = await resolveCardId(budget, env, identification)

  const grades: Array<{ key: 'raw' | 'psa9' | 'psa10' | 'held'; grade: string }> = [
    { key: 'raw', grade: 'Raw' },
    { key: 'psa9', grade: 'PSA 9' },
    { key: 'psa10', grade: 'PSA 10' },
  ]
  const held = gradeLabel(identification)
  if (identification.slabbed && held !== 'PSA 9' && held !== 'PSA 10' && held !== 'Raw') {
    grades.push({ key: 'held', grade: held })
  }

  const found: Record<string, SoldSale[]> = { raw: [], psa9: [], psa10: [], held: [] }
  let calls = 0
  const cert = identification.hedgeCert || identification.certNumber
  const grader = identification.hedgeGrader || identification.grader
  const useCert = Boolean(identification.slabbed && cert && grader && !UNSUPPORTED_CERT.has(String(grader).toUpperCase()))

  for (const item of grades) {
    if (!budget.take(false)) {
      budget.markScanWaiting()
      break
    }
    calls += 1
    if (useCert && item.grade !== 'Raw') {
      const res = await hedgeCompsByCert(env, cert!, String(grader), item.grade)
      if (res.rateLimited) { budget.block(res.retryAfter); break }
      if (res.ok && res.sales.length) {
        found[item.key] = salesInWindow(res.sales, now)
        continue
      }
    }
    if (!cardId) continue
    const res = await hedgeComps(env, cardId, item.grade)
    if (res.rateLimited) { budget.block(res.retryAfter); break }
    if (res.ok) found[item.key] = salesInWindow(res.sales, now)
  }
  await budget.save()

  const raw = compFrom(found.raw ?? [])
  const psa9 = compFrom(found.psa9 ?? [])
  const psa10 = compFrom(found.psa10 ?? [])
  const heldSales = found.held ?? []
  const useHeldBucket = identification.slabbed && held !== 'Raw' && held !== 'PSA 9' && held !== 'PSA 10'
  const displayRaw = useHeldBucket ? compFrom(heldSales) : raw
  const primarySales = useHeldBucket
    ? heldSales
    : identification.slabbed && held === 'PSA 10'
      ? (found.psa10 ?? [])
      : identification.slabbed && held === 'PSA 9'
        ? (found.psa9 ?? [])
        : (found.raw ?? [])
  const allSales = [...primarySales, ...(found.raw ?? []), ...(found.psa9 ?? []), ...(found.psa10 ?? [])]
  const any = [displayRaw, psa9, psa10].some((c) => c.saleCount >= MIN_COMP_SALES)

  return {
    raw: displayRaw,
    psa9,
    psa10,
    confidence: any ? ('high' as const) : ('low' as const),
    sourceUrls: allSales.map((s) => s.url).filter(Boolean).slice(0, 12),
    marketNotes: any ? ['Sold source: Card Hedge'] : ['No sales found'],
    sales: primarySales.map((s) => ({ title: s.title, price: s.price, soldAt: s.soldAt, url: s.url, platform: s.platform })),
    salesByGrade: {
      raw: (found.raw ?? []).map((s) => ({ title: s.title, price: s.price, soldAt: s.soldAt, url: s.url, platform: s.platform })),
      psa9: (found.psa9 ?? []).map((s) => ({ title: s.title, price: s.price, soldAt: s.soldAt, url: s.url, platform: s.platform })),
      psa10: (found.psa10 ?? []).map((s) => ({ title: s.title, price: s.price, soldAt: s.soldAt, url: s.url, platform: s.platform })),
    },
    source: 'Card Hedge',
    calls,
  }
}

/**
 * Autocomplete / manual search directly against Card Hedge catalog.
 */
export async function autocompleteHedgeCards(env: ScanEnv, query: string, sport?: string) {
  if (!env.CARDHEDGER_API_KEY || query.trim().length < 2) return []
  const budget = await openHedgeBudget(env, 'scan')
  if (!budget.take(false)) {
    budget.markScanWaiting()
    await budget.save()
    return []
  }
  const cat = sport && sport !== 'Other' ? sport : undefined
  const res = await searchHedgeCatalog(env, query, cat, 20)
  if (res.rateLimited) budget.block(res.retryAfter)
  await budget.save()
  if (!res.ok) return []
  return (res.data?.cards ?? []).map((c) => hedgeCardToCandidate(c))
}
