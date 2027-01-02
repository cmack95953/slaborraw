import type { SoldSale } from './soldComps'
import type { ParsedListingCard, OpportunitySport } from './opportunityParse'

/**
 * Card Hedge official API (https://api.cardhedger.com). Real recorded sales only.
 * Never uses price estimates or FMV from image or catalog endpoints.
 */
const BASE = 'https://api.cardhedger.com'

export interface CardHedgeEnv {
  CARDHEDGER_API_KEY?: string
}

export interface HedgeCard {
  card_id: string
  description: string
  player?: string
  set?: string
  number?: string
  variant?: string
  image?: string | null
  category?: string | null
  rookie?: boolean
}

export interface HedgeResult<T> {
  ok: boolean
  status: number
  data: T | null
  rateLimited: boolean
  retryAfter: number | null
}

function retryAfterSeconds(headers: Headers): number | null {
  const raw = headers.get('Retry-After')
  if (raw) {
    const seconds = Number(raw)
    if (Number.isFinite(seconds)) return Math.max(1, Math.ceil(seconds))
    const at = Date.parse(raw)
    if (Number.isFinite(at)) return Math.max(1, Math.ceil((at - Date.now()) / 1000))
  }
  const reset = Number(headers.get('X-RateLimit-Reset'))
  if (Number.isFinite(reset) && reset > 0) {
    const ms = reset > 1e12 ? reset : reset * 1000
    return Math.max(1, Math.ceil((ms - Date.now()) / 1000))
  }
  return null
}

async function post<T>(env: CardHedgeEnv, path: string, body: unknown): Promise<HedgeResult<T>> {
  if (!env.CARDHEDGER_API_KEY) return { ok: false, status: 0, data: null, rateLimited: false, retryAfter: null }
  try {
    const response = await fetch(`${BASE}${path}`, {
      method: 'POST',
      headers: { 'X-API-Key': env.CARDHEDGER_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    if (response.status === 429) return { ok: false, status: 429, data: null, rateLimited: true, retryAfter: retryAfterSeconds(response.headers) }
    if (!response.ok) return { ok: false, status: response.status, data: null, rateLimited: false, retryAfter: null }
    return { ok: true, status: response.status, data: (await response.json()) as T, rateLimited: false, retryAfter: null }
  } catch {
    return { ok: false, status: 0, data: null, rateLimited: false, retryAfter: null }
  }
}

export { post as hedgePost }

const CATEGORY: Record<OpportunitySport, string> = {
  NFL: 'Football',
  NBA: 'Basketball',
  MLB: 'Baseball',
  Pokemon: 'Pokemon',
}

export function hedgeGrade(card: ParsedListingCard): string {
  if (!card.grade.slabbed) return 'Raw'
  return `${card.grade.grader ?? 'PSA'} ${card.grade.grade ?? ''}`.trim()
}

function cleanNumber(num: string | undefined): string {
  const raw = (num || '').replace(/^#/, '').trim().toLowerCase()
  // Normalize Pokemon slash numbers like 128/124 -> 128, GG44/GG70 -> gg44
  return raw.includes('/') ? raw.split('/')[0]!.replace(/^0+(\d)/, '$1') : raw.replace(/^0+(\d)/, '$1')
}

export async function searchHedgeCards(env: CardHedgeEnv, card: ParsedListingCard, sport: OpportunitySport, listingTitle?: string) {
  const number = cleanNumber(card.cardNumber)
  const set = (card.setName || '').replace(/\s+(football|baseball|basketball|pokemon)$/i, '')
  const parallel = card.officialParallel && !/^base$/i.test(card.officialParallel) ? card.officialParallel : ''
  // Pull key insert hint if present in listing title (Downtown, Uptown, Kaboom, Color Blast, etc.)
  const insertHint = listingTitle?.match(/\b(downtown|uptowns?|kaboom|color blast|stained glass|manga|gold star|shining|galarian gallery|illustration rare)\b/i)?.[1] ?? ''
  const search = [
    card.year,
    card.manufacturer !== 'Pokemon' ? card.manufacturer : '',
    set,
    card.playerOrPokemon,
    insertHint,
    parallel,
    number,
  ].filter(Boolean).join(' ')
  return post<{ cards?: HedgeCard[] }>(env, '/v1/cards/card-search', {
    search,
    category: CATEGORY[sport],
    page_size: 40,
  })
}

export async function searchHedgeCatalog(env: CardHedgeEnv, search: string, category?: string, pageSize = 20) {
  return post<{ cards?: HedgeCard[] }>(env, '/v1/cards/card-search', {
    search: search.trim(),
    ...(category ? { category } : {}),
    page_size: Math.min(40, Math.max(1, pageSize)),
  })
}

export async function hedgeDetailsByAuctionId(env: CardHedgeEnv, itemId: string) {
  return post<{ status?: string; cards?: HedgeCard[] }>(env, '/v1/cards/details-by-auction-id', { auction_id: itemId })
}

interface HedgeSale {
  price?: number | string
  sale_date?: string
  price_source?: string
  sale_url?: string
  grade?: string
  title?: string
  image?: string
}

function toSales(rows: HedgeSale[] | undefined, grade: string): SoldSale[] {
  const want = grade.toLowerCase().replace(/\s+/g, ' ').trim()
  const out: SoldSale[] = []
  for (const row of rows ?? []) {
    const price = Number(row.price)
    if (!Number.isFinite(price) || price <= 0) continue
    const got = (row.grade ?? grade).toLowerCase().replace(/\s+/g, ' ').trim()
    if (want && got !== want) continue
    const url = (row.sale_url || '').split('?')[0] || ''
    out.push({
      title: row.title || '',
      price,
      soldAt: row.sale_date || null,
      url,
      platform: row.price_source ? `Card Hedge (${row.price_source})` : 'Card Hedge',
      imageUrl: row.image ?? null,
    })
  }
  return out
}

function dateRange(days: number) {
  const end = new Date()
  const start = new Date(end.getTime() - days * 24 * 60 * 60 * 1000)
  return { start_date: start.toISOString().slice(0, 10), end_date: end.toISOString().slice(0, 10) }
}

export async function hedgeComps(env: CardHedgeEnv, cardId: string, grade: string) {
  const result = await post<{ raw_prices?: HedgeSale[] }>(env, '/v1/cards/comps', {
    card_id: cardId,
    count: 40,
    grade,
    include_raw_prices: true,
    date_range: dateRange(180),
  })
  return { ...result, sales: result.ok ? toSales(result.data?.raw_prices, grade) : [] }
}

export async function hedgeCompsByCert(env: CardHedgeEnv, cert: string, grader: string, expectedGrade?: string) {
  const result = await post<{ raw_prices?: HedgeSale[]; sales?: HedgeSale[]; card?: HedgeCard; grade_used?: string }>(env, '/v1/cards/comps-by-cert', {
    cert_number: cert,
    grading_company: grader,
    ...(expectedGrade ? { grade: expectedGrade } : {}),
    limit: 40,
    date_range: dateRange(180),
  })
  const rows = result.data?.sales ?? result.data?.raw_prices
  const grade = result.data?.grade_used ?? ''
  const mismatch = Boolean(expectedGrade && grade && grade.toLowerCase() !== expectedGrade.toLowerCase())
  return { ...result, sales: result.ok && !mismatch ? toSales(rows, expectedGrade || grade || (rows?.[0]?.grade ?? '')) : [], card: result.data?.card ?? null }
}

const STOP = new Set(
  'the a an and of with rc rookie rookies card cards psa bgs sgc cgc tag gem mint mt nm ex authentic panini topps football basketball baseball nfl nba mlb pokemon tcg ssp sp rare case hit hits hot invest read description look wow no nr qty base set edition flagship ii jr sr iii low pop insert pack fresh free shipping fast clean sharp hobby retail exclusive single singles trading sports ebay nmmt near sleeved toploader goat hof mvp qb wr rb pg sg sf pf ss dh english en sgc9 psa9 psa10 mint+ pristine'.split(' '),
)
const TEAMS = new Set(
  'cardinals falcons ravens bills panthers bears bengals browns cowboys broncos lions packers texans colts jaguars chiefs raiders chargers rams dolphins vikings patriots saints giants jets eagles steelers seahawks buccaneers bucs titans commanders washington arizona atlanta baltimore buffalo carolina chicago cincinnati cleveland dallas denver detroit houston indianapolis jacksonville kansas city las vegas angeles miami minnesota england orleans york philadelphia pittsburgh san francisco seattle tampa tennessee hawks celtics nets hornets cavaliers cavs mavericks mavs nuggets pistons warriors rockets pacers clippers lakers grizzlies heat bucks timberwolves pelicans knicks thunder magic sixers suns blazers kings spurs raptors jazz wizards toronto utah boston brooklyn charlotte memphis orlando sacramento portland milwaukee oklahoma diamondbacks dbacks braves orioles cubs reds guardians rockies tigers astros angels dodgers marlins brewers twins mets yankees athletics phillies pirates padres mariners rays nationals prospect prospects'.split(' '),
)
const SYN: Record<string, string> = {
  prizms: 'prizm',
  refractors: 'refractor',
  variations: 'variation',
  uptowns: 'uptown',
  autographs: 'auto',
  autograph: 'auto',
  autographed: 'auto',
  signed: 'auto',
  holos: 'holo',
}

/** Descriptor words that keep color & parallel words (green, red, blue, holo, etc.). */
function words(text: string, player: string): Set<string> {
  let t = text.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[\u2019']/g, '').replace(/[^a-z0-9/#.-]+/g, ' ')
  t = t.replace(/\b(psa|bgs|sgc|cgc|tag)\s*\d+(\.\d+)?\b/g, ' ')
  t = t.replace(/\b(19|20)\d{2}\b(\s*[-/]\s*\d{2}\b)?/g, ' ')
  t = t.replace(/#?\s*\d{1,4}\s*\/\s*\d{1,4}\b/g, ' ')
  t = t.replace(/\/\s*\d{1,4}\b/g, ' ')
  const playerTokens = new Set(player.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(' ').filter(Boolean))
  const out = new Set<string>()
  for (let w of t.split(' ')) {
    w = w.replace(/^[#.]+|[.#-]+$/g, '')
    if (!w || STOP.has(w) || TEAMS.has(w) || playerTokens.has(w)) continue
    if (/^\d{6,}$/.test(w)) continue
    if (SYN[w]) w = SYN[w]!
    out.add(w)
  }
  return out
}

/**
 * Pick the Card Hedge catalog card that is the same exact card as the listing.
 * Year, card number and the descriptive words (set, insert, parallel) must agree.
 * Returns null when no candidate matches or when two different cards match.
 */
export function pickExactHedgeCard(listingTitle: string, card: ParsedListingCard, candidates: HedgeCard[]): HedgeCard | null {
  const number = cleanNumber(card.cardNumber)
  const listing = words(listingTitle, card.playerOrPokemon)
  if (number) {
    listing.delete(number)
    listing.delete('#' + number)
  }
  const matches = new Map<string, HedgeCard>()
  for (const candidate of candidates) {
    const desc = `${candidate.description ?? ''} ${candidate.variant ?? ''} ${candidate.set ?? ''}`
    if (card.year && !desc.includes(card.year)) continue
    const candNumber = cleanNumber(candidate.number)
    if (number && candNumber && candNumber !== number) continue
    if (number && !candNumber) continue
    const variant = (candidate.variant ?? '').toLowerCase()
    const isBase = !variant || /^base\b/.test(variant)
    const cand = words(`${candidate.set ?? ''} ${candidate.description ?? ''} ${isBase ? '' : candidate.variant ?? ''}`, card.playerOrPokemon)
    if (candNumber) {
      cand.delete(candNumber)
      cand.delete('#' + candNumber)
    }
    if (listing.size !== cand.size) continue
    let same = true
    for (const w of listing) if (!cand.has(w)) { same = false; break }
    if (same) matches.set(candidate.card_id, candidate)
  }
  if (matches.size !== 1) return null
  return [...matches.values()][0]!
}
