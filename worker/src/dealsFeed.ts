import { applicationToken, searchFeedListings, ebayProductionReady, type EbayBrowseEnv, type FeedListing } from './ebayBrowse'
import { lookupExactEbaySales } from './exactEbaySold'
import { qualifyingExactSales, averageSales, discountPct, MIN_COMP_SALES, salesInWindow } from './opportunityDeals'
import { parseListingCard, cardIdentityKey, exactCardLabel, type CardHold, type OpportunitySport, type ParsedListingCard } from './opportunityParse'
import type { SoldSale, EbaySoldEnv } from './soldComps'
import { titleDescriptors } from './exactTitleMatch'
import { fetchItemCert } from './slabCerts'
import { searchHedgeCards, pickExactHedgeCard, hedgeComps, hedgeCompsByCert, hedgeGrade, type CardHedgeEnv } from './cardHedge'
import { openHedgeBudget, type HedgeBudget, type HedgeLimitEnv } from './hedgeLimit'
import { detectCaseHit } from './caseHits'

export const FEED_SPORTS: OpportunitySport[] = ['NFL', 'NBA', 'MLB', 'Pokemon']
export const FEED_HOLDS: CardHold[] = ['raw', 'slab']
export const AUCTION_WINDOW_MS = 6 * 60 * 60 * 1000
const MIN_PRICE = 200
const LISTING_TTL_MS = 3 * 60 * 60 * 1000
const COMP_TTL_MS = 6 * 60 * 60 * 1000
const MAX_SECTION = 200

/** Default watched players & Pokemon, mirrored from src/config/opportunityPlayers.ts. */
export const FEED_PLAYERS: Record<OpportunitySport, string[]> = {
  NFL: [
    'Patrick Mahomes', 'Josh Allen', 'Lamar Jackson', 'Joe Burrow', 'Jalen Hurts',
    'Justin Herbert', 'C.J. Stroud', 'Jordan Love', 'Brock Purdy', 'Dak Prescott',
    'Jared Goff', 'Tua Tagovailoa', 'Trevor Lawrence', 'Kyler Murray', 'Caleb Williams',
    'Jayden Daniels', 'Drake Maye', 'Bo Nix', 'J.J. McCarthy', 'Bryce Young',
    'Justin Jefferson', "Ja'Marr Chase", 'CeeDee Lamb', 'Tyreek Hill', 'Travis Kelce',
    'Christian McCaffrey', 'Saquon Barkley', 'Derrick Henry', 'Amon-Ra St. Brown', 'Puka Nacua',
    'Jahmyr Gibbs', 'Bijan Robinson', 'Marvin Harrison Jr.', 'Malik Nabers', 'Rome Odunze',
    'Ashton Jeanty', 'Cam Ward', 'Travis Hunter', 'Tetairoa McMillan', 'Cam Skattebo',
  ],
  NBA: [
    'Shai Gilgeous-Alexander', 'Luka Doncic', 'Giannis Antetokounmpo', 'Jayson Tatum', 'Nikola Jokic',
    'Joel Embiid', 'Anthony Edwards', 'Donovan Mitchell', 'Devin Booker', 'Stephen Curry',
    'LeBron James', 'Kevin Durant', 'Jalen Brunson', 'Tyrese Haliburton', 'Anthony Davis',
    'Ja Morant', 'Trae Young', 'Jaylen Brown', 'Damian Lillard', "De'Aaron Fox",
    'Domantas Sabonis', 'Paolo Banchero', 'Cade Cunningham', 'Scottie Barnes', 'LaMelo Ball',
    'Zion Williamson', 'Kyrie Irving', 'James Harden', 'Victor Wembanyama', 'Chet Holmgren',
    'Amen Thompson', 'Jalen Williams', 'Cooper Flagg', 'Dylan Harper', 'Ace Bailey',
    'VJ Edgecombe', 'Kon Knueppel', 'Zaccharie Risacher', 'Stephon Castle',
  ],
  MLB: [
    'Aaron Judge', 'Shohei Ohtani', 'Juan Soto', 'Kyle Schwarber', 'Pete Alonso',
    'Yordan Alvarez', 'Matt Olson', 'Ronald Acuna Jr.', 'Mookie Betts', 'Freddie Freeman',
    'Bryce Harper', 'Mike Trout', 'Fernando Tatis Jr.', 'Rafael Devers', 'Austin Riley',
    'Vladimir Guerrero Jr.', 'Jose Ramirez', 'Manny Machado', 'Corey Seager', 'Gunnar Henderson',
    'Bobby Witt Jr.', 'Julio Rodriguez', 'Francisco Lindor', 'Trea Turner', 'Marcus Semien',
    'Adley Rutschman', 'Paul Skenes', 'Elly De La Cruz', 'Jackson Chourio', 'Jackson Merrill',
    'Junior Caminero', 'James Wood', 'Wyatt Langford', 'Jackson Holliday', 'Roman Anthony',
    'Jac Caglianone', 'Nick Kurtz', 'Kristian Campbell',
  ],
  Pokemon: [
    'Charizard', 'Pikachu', 'Umbreon', 'Rayquaza', 'Mewtwo',
    'Lugia', 'Gengar', 'Mew', 'Espeon', 'Giratina',
    'Blastoise', 'Venusaur', 'Dragonite', 'Sylveon', 'Kyogre',
    'Groudon', 'Arceus', 'Gyarados', 'Snorlax', 'Eevee',
    'Celebi', 'Ho-Oh', 'Suicune', 'Tyranitar', 'Alakazam',
    'Gardevoir', 'Greninja', 'Latias', 'Latios', 'Flareon',
  ],
}

const SPORT_WORD: Record<OpportunitySport, string> = {
  NFL: 'football',
  NBA: 'basketball',
  MLB: 'baseball',
  Pokemon: 'pokemon card',
}

export interface FeedEnv extends EbayBrowseEnv, EbaySoldEnv, CardHedgeEnv, HedgeLimitEnv {
  CARDHEDGE_FEED_CALLS_PER_RUN?: string
  DEALS_PLAYERS_PER_RUN?: string
}

export interface FeedTile {
  id: string
  player: string
  sport: OpportunitySport
  hold: CardHold
  title: string
  cardLabel: string
  imageUrl: string | null
  listingUrl: string
  format: 'auction' | 'bin'
  price: number
  shipping: number
  total: number
  bidCount: number | null
  endsAt: string | null
  seller: string | null
  sellerFeedbackPct: number | null
  sellerFeedbackScore: number | null
  serial: string | null
  isAuto: boolean
  isRookie: boolean
  isSerial: boolean
  caseHitLabel?: string | null
  gradeLabel: string
  compAverage: number | null
  saleCount: number
  discountPct: number | null
  sales: Array<{ title: string; price: number; soldAt: string | null; url: string; platform?: string }>
}

export type FeedSectionId = 'endingSoon' | 'underComps' | 'caseHits' | 'bidWars' | 'underRadar' | 'rareFinds' | 'budget'

export interface FeedSection {
  id: FeedSectionId
  title: string
  subtitle: string
  count: number
  items: FeedTile[]
}

export interface SportFeed {
  sport: OpportunitySport
  updatedAt: string
  playersTotal: number
  playersCovered: number
  holds: Record<CardHold, { sections: FeedSection[] }>
}

interface StoredListing extends FeedListing {
  player: string
}

interface CompsBlob {
  cards: Record<string, { at: number; sales: SoldSale[] }>
}

function cacheReq(key: string): Request {
  return new Request('https://cache.slaborraw.internal/' + encodeURIComponent(key))
}

async function readJson<T>(env: FeedEnv, key: string, fallback: T): Promise<T> {
  try {
    const hit = await (caches as unknown as { default: Cache }).default.match(cacheReq(key))
    if (hit) return (await hit.json()) as T
  } catch {
    // Ignore edge cache read errors.
  }
  const store = env.SLABORRAW_KV
  if (!store) return fallback
  try {
    const raw = await store.get(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

async function writeJson(env: FeedEnv, key: string, value: unknown, persistKv = true) {
  const body = JSON.stringify(value)
  try {
    await (caches as unknown as { default: Cache }).default.put(
      cacheReq(key),
      new Response(body, { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=21600' } }),
    )
  } catch {
    // Ignore edge cache write errors.
  }
  const store = env.SLABORRAW_KV
  if (!store || !persistKv) return
  try {
    await store.put(key, body)
  } catch {
    // Free-tier KV daily put limit reached; edge cache still serves fresh data until 00:00 UTC reset.
  }
}

function jobs(): Array<{ sport: OpportunitySport; player: string }> {
  const out: Array<{ sport: OpportunitySport; player: string }> = []
  const max = Math.max(...FEED_SPORTS.map((sport) => FEED_PLAYERS[sport].length))
  for (let i = 0; i < max; i++) {
    for (const sport of FEED_SPORTS) {
      const player = FEED_PLAYERS[sport][i]
      if (player) out.push({ sport, player })
    }
  }
  return out
}

function holdOf(card: ParsedListingCard): CardHold {
  return card.grade.slabbed ? 'slab' : 'raw'
}

export function auctionInWindow(listing: { format: string; endsAt: string | null }, now: number): boolean {
  if (listing.format !== 'auction') return true
  if (!listing.endsAt) return false
  const end = Date.parse(listing.endsAt)
  return Number.isFinite(end) && end > now && end <= now + AUCTION_WINDOW_MS
}

function serialDenominator(serial: string | null | undefined): number | null {
  if (!serial) return null
  const m = serial.match(/(\d+)\s*$/)
  return m ? Number(m[1]) : null
}

const HEDGE_IGNORE = new Set(['raw', 'base'])
function hedgeSignature(title: string, player: string): string {
  const cleaned = title.replace(/\s+-\s+(raw|psa|bgs|sgc|cgc|tag)\b.*$/i, '')
  const set = new Set<string>()
  for (const w of titleDescriptors(cleaned, player)) {
    if (HEDGE_IGNORE.has(w)) continue
    if (/^[a-z]{1,5}-?[a-z]*\d+[a-z0-9-]*$/.test(w) && /\d/.test(w) && !/^\d+$/.test(w)) continue
    set.add(w)
  }
  return [...set].sort().join(' ')
}

function saleDedupeKey(sale: SoldSale): string {
  const item = sale.url.match(/\/itm\/(?:[^/?#]+\/)?(\d+)/)?.[1]
  if (item) return `ebay:${item}`
  return `${sale.url}|${sale.price}|${(sale.soldAt ?? '').slice(0, 10)}`
}

/** Card Hedge sales first (primary), then Fanatics sales not already present. */
function mergeSales(primary: SoldSale[], secondary: SoldSale[]): SoldSale[] {
  const seen = new Set<string>()
  const out: SoldSale[] = []
  for (const sale of [...primary, ...secondary]) {
    const key = saleDedupeKey(sale)
    const loose = `${sale.price}|${(sale.soldAt ?? '').slice(0, 10)}`
    if (seen.has(key) || seen.has(loose)) continue
    seen.add(key)
    seen.add(loose)
    out.push(sale)
  }
  return out
}

function tileFrom(
  listing: StoredListing,
  card: ParsedListingCard,
  sport: OpportunitySport,
  sales: SoldSale[] | undefined,
  now: number,
  hedgeSalesFor?: (listing: StoredListing, card: ParsedListingCard) => SoldSale[] | null,
): FeedTile {
  const shipping = listing.shipping ?? 0
  const total = Math.round((listing.price + shipping) * 100) / 100
  const fanaticsExact = sales ? qualifyingExactSales(sales, card, now, listing.title) : []
  const hedge = hedgeSalesFor ? hedgeSalesFor(listing, card) : null
  const exact = mergeSales(hedge ?? [], fanaticsExact)
  const average = exact.length >= MIN_COMP_SALES ? averageSales(exact) : null
  const discount = average && average > 0 ? discountPct(total, average) : null
  return {
    id: listing.id,
    player: card.playerOrPokemon,
    sport,
    hold: holdOf(card),
    title: listing.title,
    cardLabel: exactCardLabel(card),
    imageUrl: listing.imageUrl,
    listingUrl: listing.url,
    format: listing.format,
    price: listing.price,
    shipping,
    total,
    bidCount: listing.bidCount ?? (listing.format === 'auction' ? 0 : null),
    endsAt: listing.endsAt,
    seller: listing.seller ?? null,
    sellerFeedbackPct: listing.sellerFeedbackPct ?? null,
    sellerFeedbackScore: listing.sellerFeedbackScore ?? null,
    serial: card.printRun ?? null,
    isAuto: card.isAuto,
    isRookie: card.isRookie,
    isSerial: card.isSerial,
    caseHitLabel: detectCaseHit(listing.title, card, sport),
    gradeLabel: card.grade.label,
    compAverage: average,
    saleCount: exact.length,
    discountPct: discount,
    sales: exact.slice(0, 12).map((sale) => ({
      title: sale.title,
      price: sale.price,
      soldAt: sale.soldAt,
      url: sale.url,
      platform: sale.platform,
    })),
  }
}

function endMs(tile: FeedTile): number {
  const t = tile.endsAt ? Date.parse(tile.endsAt) : Number.NaN
  return Number.isFinite(t) ? t : Number.POSITIVE_INFINITY
}

export function buildSections(tiles: FeedTile[], now: number): FeedSection[] {
  const live = tiles.filter((tile) => tile.total >= MIN_PRICE && auctionInWindow(tile, now))
  const auctions = live.filter((tile) => tile.format === 'auction')
  const dedupe = (items: FeedTile[]) => {
    const seen = new Set<string>()
    return items.filter((item) => {
      if (seen.has(item.id)) return false
      seen.add(item.id)
      return true
    })
  }
  const endingSoon = dedupe([...auctions].sort((a, b) => endMs(a) - endMs(b)))
  const underComps = dedupe(
    live
      .filter((tile) => tile.discountPct != null && tile.discountPct > 0 && tile.saleCount >= MIN_COMP_SALES)
      .sort((a, b) => (b.discountPct ?? 0) - (a.discountPct ?? 0)),
  )
  const caseHits = dedupe(live.filter((tile) => Boolean(tile.caseHitLabel)).sort((a, b) => (b.discountPct ?? -1000) - (a.discountPct ?? -1000) || endMs(a) - endMs(b)))
  const bidWars = dedupe([...auctions].sort((a, b) => (b.bidCount ?? 0) - (a.bidCount ?? 0) || endMs(a) - endMs(b)))
  const underRadar = dedupe(auctions.filter((tile) => (tile.bidCount ?? 0) <= 2).sort((a, b) => endMs(a) - endMs(b)))
  const rareFinds = dedupe(
    live
      .filter((tile) => {
        const denom = serialDenominator(tile.serial)
        return tile.isAuto || (denom != null && denom <= 25)
      })
      .sort((a, b) => endMs(a) - endMs(b) || a.total - b.total),
  )
  const budget = dedupe(
    live
      .filter((tile) => tile.total >= 200 && tile.total <= 500)
      .sort((a, b) => {
        const da = a.discountPct ?? -1000
        const db = b.discountPct ?? -1000
        return db - da || a.total - b.total
      }),
  )
  const section = (id: FeedSectionId, title: string, subtitle: string, items: FeedTile[]): FeedSection => ({
    id,
    title,
    subtitle,
    count: items.length,
    items: items.slice(0, MAX_SECTION),
  })
  return [
    section('endingSoon', 'Ending Soon', 'Auctions ending within 6 hours.', endingSoon),
    section('underComps', 'Under Comps', 'Priced under real sales of the exact card.', underComps),
    section('caseHits', 'Case Hits', 'Curated case hits, SSPs and 1/1s.', caseHits),
    section('bidWars', 'Bid Wars', 'Most bids, ending within 6 hours.', bidWars),
    section('underRadar', 'Under the Radar', 'Few bids, ending soon.', underRadar),
    section('rareFinds', 'Low Pop / Rare Finds', 'Serial numbered /25 or less, 1/1s, and autos.', rareFinds),
    section('budget', 'Budget Finds', '$200 to $500.', budget),
  ]
}

interface HedgeBlob {
  ids: Record<string, { at: number; cardId: string | null }>
  comps: Record<string, { at: number; sales: SoldSale[]; via: string; sig?: string; title?: string }>
  certs: Record<string, { cert: string | null; grader: string | null }>
}

interface PlayerStore extends HedgeBlob {
  at: number
  listings: StoredListing[]
  fanatics: CompsBlob['cards']
}

interface PlayerCursor {
  index: number
  coverage: Record<string, number>
  lastRunAt?: number
  lastError?: string | null
}

const HEDGE_ID_MISS_TTL_MS = 3 * 24 * 60 * 60 * 1000
const HEDGE_COMP_TTL_MS = 8 * 60 * 60 * 1000
const PLAYER_CURSOR_KEY = 'deals-feed:playercursor:v1'
const ALTERED = /\b(altered|authentic|auth)\b/i

function configInt(raw: string | undefined, fallback: number, min: number, max: number): number {
  const n = Number(raw)
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.floor(n))) : fallback
}

export function playerStoreKey(sport: OpportunitySport, player: string): string {
  return 'deals-player:v1:' + sport + ':' + encodeURIComponent(player.toLowerCase())
}

type Candidate = { listing: StoredListing; card: ParsedListingCard; identity: string; key: string; rank: number }

/** Interleave raw and slab candidates so both holds get Card Hedge comps every run. */
function interleaveByHold(candidates: Candidate[]): Candidate[] {
  const raw = candidates.filter((c) => !c.card.grade.slabbed)
  const slab = candidates.filter((c) => c.card.grade.slabbed)
  const out: Candidate[] = []
  const max = Math.max(raw.length, slab.length)
  for (let i = 0; i < max; i++) {
    if (raw[i]) out.push(raw[i]!)
    if (slab[i]) out.push(slab[i]!)
  }
  return out
}

async function fillPlayerCardHedge(
  env: FeedEnv,
  sport: OpportunitySport,
  store: PlayerStore,
  candidates: Candidate[],
  budget: HedgeBudget,
  maxCalls: number,
  now: number,
): Promise<number> {
  if (!env.CARDHEDGER_API_KEY || maxCalls <= 0) return 0
  let calls = 0

  const byKey = new Map<string, Candidate>()
  for (const c of candidates) {
    if (ALTERED.test(c.listing.title)) continue
    const prev = byKey.get(c.key)
    if (
      !prev ||
      (store.certs[c.listing.id]?.cert && !store.certs[prev.listing.id]?.cert) ||
      (!store.certs[prev.listing.id]?.cert && c.rank < prev.rank)
    ) {
      byKey.set(c.key, c)
    }
  }
  const pending = (c: Candidate) => Number(Boolean(store.ids[c.key]?.cardId && !store.comps[c.key]))
  const sorted = [...byKey.values()].sort((a, b) => pending(b) - pending(a) || a.rank - b.rank)
  const ordered = interleaveByHold(sorted)

  for (const cand of ordered) {
    if (calls >= maxCalls) break
    const comp = store.comps[cand.key]
    if (comp && now - comp.at < HEDGE_COMP_TTL_MS) continue
    const expected = hedgeGrade(cand.card)
    const certInfo = store.certs[cand.listing.id]
    if (cand.card.grade.slabbed && certInfo?.cert && certInfo.grader && certInfo.grader !== 'TAG') {
      if (!budget.take(false)) break
      calls += 1
      const res = await hedgeCompsByCert(env, certInfo.cert, certInfo.grader, expected)
      if (res.rateLimited) { budget.block(res.retryAfter); break }
      if (res.ok && res.sales.length) {
        store.comps[cand.key] = { at: Date.now(), sales: res.sales.slice(0, 40), via: 'cert' }
        continue
      }
      if (calls >= maxCalls) break
    }
    let id: { at: number; cardId: string | null } | undefined = store.ids[cand.key]
    if (id && !id.cardId && now - id.at >= HEDGE_ID_MISS_TTL_MS) {
      delete store.ids[cand.key]
      id = undefined
    }
    if (!id) {
      if (!budget.take(false)) break
      calls += 1
      const res = await searchHedgeCards(env, cand.card, sport, cand.listing.title)
      if (res.rateLimited) { budget.block(res.retryAfter); break }
      if (!res.ok) continue
      const pick = pickExactHedgeCard(cand.listing.title, cand.card, res.data?.cards ?? [])
      id = { at: Date.now(), cardId: pick?.card_id ?? null }
      store.ids[cand.key] = id
    }
    if (!id.cardId) continue
    if (calls >= maxCalls) break
    if (!budget.take(false)) break
    calls += 1
    const res = await hedgeComps(env, id.cardId, expected)
    if (res.rateLimited) { budget.block(res.retryAfter); break }
    if (res.ok) store.comps[cand.key] = { at: Date.now(), sales: res.sales.slice(0, 40), via: 'card' }
  }
  return calls
}

export async function readSportFeed(env: FeedEnv, sport: OpportunitySport): Promise<SportFeed | null> {
  return readJson<SportFeed | null>(env, 'deals-feed:v1:' + sport, null)
}

/**
 * One cron / refresh step. Processes DEALS_PLAYERS_PER_RUN players (default 3) per minute,
 * staying well within Worker subrequest (<45) and CPU limits while refreshing all ~147 players
 * in under an hour. Uses the shared Card Hedge rate limiter with scans taking priority.
 */
export async function runFeedStep(
  env: FeedEnv,
): Promise<{ processed: string[]; error: string | null; cardHedgeCalls: number; certs: { lookedUp: number; withCert: number } }> {
  if (!ebayProductionReady(env)) return { processed: [], error: 'eBay production keys not configured', cardHedgeCalls: 0, certs: { lookedUp: 0, withCert: 0 } }
  const all = jobs()
  if (!all.length) return { processed: [], error: null, cardHedgeCalls: 0, certs: { lookedUp: 0, withCert: 0 } }

  const playersPerRun = configInt(env.DEALS_PLAYERS_PER_RUN, 3, 1, 5)
  const totalHedgeBudget = configInt(env.CARDHEDGE_FEED_CALLS_PER_RUN, 18, 2, 26)
  const perPlayerHedge = Math.max(2, Math.floor(totalHedgeBudget / playersPerRun))

  const [rawCursor, token, budget] = await Promise.all([
    readJson<PlayerCursor | null>(env, PLAYER_CURSOR_KEY, null),
    applicationToken(env),
    openHedgeBudget(env, 'feed'),
  ])
  if (!token) return { processed: [], error: 'eBay application token failed', cardHedgeCalls: 0, certs: { lookedUp: 0, withCert: 0 } }

  const cursor: PlayerCursor = rawCursor ?? { index: 0, coverage: {} }
  cursor.coverage ??= {}

  const batch: Array<{ sport: OpportunitySport; player: string; jobId: string }> = []
  let idx = ((cursor.index % all.length) + all.length) % all.length
  for (let i = 0; i < playersPerRun; i++) {
    const job = all[idx]!
    batch.push({ ...job, jobId: `${job.sport}:${job.player}` })
    idx = (idx + 1) % all.length
  }
  cursor.index = idx

  // Read player stores in parallel.
  const stores = await Promise.all(
    batch.map((job) => readJson<PlayerStore | null>(env, playerStoreKey(job.sport, job.player), null)),
  )

  const now = Date.now()
  let lastError: string | null = null
  let totalHedgeCalls = 0
  let totalCertsLookedUp = 0
  let totalCertsFound = 0

  // Track updated tiles per touched sport so we only read/write each touched sport feed once.
  const updatedBySport = new Map<OpportunitySport, Map<string, Record<CardHold, FeedTile[]>>>()
  const storeWrites: Array<Promise<void>> = []

  for (let i = 0; i < batch.length; i++) {
    const { sport, player, jobId } = batch[i]!
    const store: PlayerStore = stores[i] ?? { at: 0, listings: [], fanatics: {}, ids: {}, comps: {}, certs: {} }
    const query = `${player} ${SPORT_WORD[sport]}`
    const [auctions, bins] = await Promise.all([
      searchFeedListings(env, token, query, 'auction', { minPrice: MIN_PRICE, endsBeforeMs: now + AUCTION_WINDOW_MS, nowMs: now }),
      searchFeedListings(env, token, query, 'bin', { minPrice: MIN_PRICE }),
    ])
    if (auctions.error && bins.error) {
      lastError = auctions.error
    } else {
      const merged = new Map<string, StoredListing>()
      for (const old of store.listings) {
        if ((old.format === 'auction' && auctions.error) || (old.format === 'bin' && bins.error)) merged.set(old.id, old)
      }
      for (const listing of [...auctions.listings, ...bins.listings]) merged.set(listing.id, { ...listing, player })
      store.listings = [...merged.values()]
        .filter((l) => l.shipping != null && auctionInWindow(l, now) && parseListingCard(l.title, player, sport))
        .slice(0, 300)
      store.at = Date.now()
    }

    const live = store.at > 0 && now - store.at < LISTING_TTL_MS
    const candidates: Candidate[] = []
    if (live) {
      for (const listing of store.listings) {
        if (listing.shipping == null || !auctionInWindow(listing, now)) continue
        const card = parseListingCard(listing.title, player, sport)
        if (!card) continue
        const identity = cardIdentityKey(card)
        const end = listing.endsAt ? Date.parse(listing.endsAt) : Number.NaN
        const rank = listing.format === 'auction' && Number.isFinite(end) ? end : Number.POSITIVE_INFINITY
        candidates.push({ listing, card, identity, key: identity + '#' + hedgeSignature(listing.title, player), rank })
      }
    }
    const prioritized = [...candidates].sort((a, b) => a.rank - b.rank)

    // Check at most 1 slab cert per run total to preserve subrequest budget for Card Hedge.
    if (totalCertsLookedUp < 1) {
      const unchecked = prioritized.find((c) => c.card.grade.slabbed && !store.certs[c.listing.id])
      if (unchecked) {
        const record = await fetchItemCert(env, token, unchecked.listing.id, unchecked.listing.title)
        totalCertsLookedUp += 1
        if (record?.cert) totalCertsFound += 1
        if (record) store.certs[unchecked.listing.id] = { cert: record.cert, grader: record.grader }
      }
    }

    try {
      const remaining = Math.max(0, totalHedgeBudget - totalHedgeCalls)
      const cap = Math.min(remaining, i === batch.length - 1 ? remaining : perPlayerHedge)
      totalHedgeCalls += await fillPlayerCardHedge(env, sport, store, prioritized, budget, cap, Date.now())
    } catch (e) {
      console.error('Card Hedge fill failed', e instanceof Error ? e.message : 'unknown error')
    }

    // Fanatics fallback: at most 1 card per player (sports only) when Card Hedge has < 2 sales.
    if (sport !== 'Pokemon') {
      const fanBudget = { used: 0, max: 2 }
      const seen = new Set<string>()
      for (const c of prioritized) {
        if (fanBudget.used >= fanBudget.max) break
        if (seen.has(c.identity)) continue
        seen.add(c.identity)
        const h = store.comps[c.key]
        if (h && now - h.at < 24 * 60 * 60 * 1000 && salesInWindow(h.sales, now).length >= MIN_COMP_SALES) continue
        const hit = store.fanatics[c.identity]
        if (hit && now - hit.at < COMP_TTL_MS) continue
        try {
          const sold = await lookupExactEbaySales(c.card, env, c.card, fanBudget)
          if (!sold.blocked) store.fanatics[c.identity] = { at: Date.now(), sales: sold.sales.slice(0, 40) }
        } catch {
          // Keep previously cached real sales.
        }
        break
      }
    }

    const hedgeCache = new Map<string, SoldSale[]>()
    const newTiles: Record<CardHold, FeedTile[]> = { raw: [], slab: [] }
    for (const c of candidates) {
      newTiles[holdOf(c.card)].push(
        tileFrom(c.listing, c.card, sport, store.fanatics[c.identity]?.sales, now, () => {
          if (!c.card.grade.slabbed && ALTERED.test(c.listing.title)) return null
          const entry = store.comps[c.key]
          if (!entry || now - entry.at > 24 * 60 * 60 * 1000) return null
          let sales = hedgeCache.get(c.key)
          if (!sales) {
            sales = salesInWindow(entry.sales, now).filter((sale) => !/\b(lot|reprint|altered)\b/i.test(sale.title))
            hedgeCache.set(c.key, sales)
          }
          return sales
        }),
      )
    }

    // Prune expired comps/certs; keep matched identities forever.
    const activeIds = new Set(store.listings.map((l) => l.id))
    for (const id of Object.keys(store.certs)) if (!activeIds.has(id)) delete store.certs[id]
    for (const [key, entry] of Object.entries(store.fanatics)) if (now - entry.at >= 24 * 60 * 60 * 1000) delete store.fanatics[key]
    for (const [key, entry] of Object.entries(store.comps)) if (now - entry.at >= 24 * 60 * 60 * 1000) delete store.comps[key]

    cursor.coverage[jobId] = store.at
    let byPlayer = updatedBySport.get(sport)
    if (!byPlayer) {
      byPlayer = new Map()
      updatedBySport.set(sport, byPlayer)
    }
    byPlayer.set(player, newTiles)
    storeWrites.push(writeJson(env, playerStoreKey(sport, player), store))
  }

  // Merge updated players into each touched sport feed.
  const feedWrites: Array<Promise<void>> = []
  for (const [sport, byPlayer] of updatedBySport.entries()) {
    const previous = await readSportFeed(env, sport)
    const holds = {} as SportFeed['holds']
    for (const hold of FEED_HOLDS) {
      const tiles = new Map<string, FeedTile>()
      for (const section of previous?.holds[hold]?.sections ?? []) {
        for (const tile of section.items) {
          if (byPlayer.has(tile.player)) continue
          const at = cursor.coverage[`${sport}:${tile.player}`]
          if (at !== undefined && now - at >= LISTING_TTL_MS) continue
          tiles.set(tile.id, tile)
        }
      }
      for (const newTiles of byPlayer.values()) {
        for (const tile of newTiles[hold]) tiles.set(tile.id, tile)
      }
      holds[hold] = { sections: buildSections([...tiles.values()], now) }
    }
    const feed: SportFeed = {
      sport,
      updatedAt: new Date().toISOString(),
      playersTotal: FEED_PLAYERS[sport].length,
      playersCovered: FEED_PLAYERS[sport].filter((p) => {
        const at = cursor.coverage[`${sport}:${p}`]
        return at !== undefined && at > 0 && now - at < LISTING_TTL_MS
      }).length,
      holds,
    }
    feedWrites.push(writeJson(env, 'deals-feed:v1:' + sport, feed))
  }

  cursor.lastRunAt = Date.now()
  cursor.lastError = lastError
  await Promise.all([...storeWrites, ...feedWrites, writeJson(env, PLAYER_CURSOR_KEY, cursor), budget.save()])
  return {
    processed: batch.map((b) => b.jobId),
    error: lastError,
    cardHedgeCalls: totalHedgeCalls,
    certs: { lookedUp: totalCertsLookedUp, withCert: totalCertsFound },
  }
}
