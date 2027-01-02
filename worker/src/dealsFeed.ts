import { applicationToken, searchFeedListings, ebayProductionReady, type EbayBrowseEnv, type FeedListing } from './ebayBrowse'
import { lookupExactEbaySales } from './exactEbaySold'
import { qualifyingExactSales, averageSales, discountPct, MIN_COMP_SALES, salesInWindow } from './opportunityDeals'
import { parseListingCard, cardIdentityKey, exactCardLabel, type CardHold, type OpportunitySport, type ParsedListingCard } from './opportunityParse'
import type { SoldSale, EbaySoldEnv } from './soldComps'
import { titleDescriptors } from './exactTitleMatch'
import { fetchItemCert } from './slabCerts'
import { searchHedgeCards, pickExactHedgeCard, hedgeComps, hedgeCompsByCert, hedgeGrade, type CardHedgeEnv } from './cardHedge'

export const FEED_SPORTS: OpportunitySport[] = ['NFL', 'NBA', 'MLB']
export const FEED_HOLDS: CardHold[] = ['raw', 'slab']
export const AUCTION_WINDOW_MS = 6 * 60 * 60 * 1000
const MIN_PRICE = 200
const LISTING_TTL_MS = 3 * 60 * 60 * 1000
const COMP_TTL_MS = 6 * 60 * 60 * 1000
/** Subrequests per cron run. The limit is 50: token, Browse calls, Fanatics calls and KV all count. */
const RUN_BUDGET = 44
const MAX_SECTION = 200

/** Default watched players, mirrored from src/config/opportunityPlayers.ts. */
export const FEED_PLAYERS: Record<OpportunitySport, string[]> = {
  "NFL": [
    "Patrick Mahomes",
    "Josh Allen",
    "Lamar Jackson",
    "Joe Burrow",
    "Jalen Hurts",
    "Justin Herbert",
    "C.J. Stroud",
    "Jordan Love",
    "Brock Purdy",
    "Dak Prescott",
    "Jared Goff",
    "Tua Tagovailoa",
    "Trevor Lawrence",
    "Kyler Murray",
    "Caleb Williams",
    "Jayden Daniels",
    "Drake Maye",
    "Bo Nix",
    "J.J. McCarthy",
    "Bryce Young",
    "Justin Jefferson",
    "Ja'Marr Chase",
    "CeeDee Lamb",
    "Tyreek Hill",
    "Travis Kelce",
    "Christian McCaffrey",
    "Saquon Barkley",
    "Derrick Henry",
    "Amon-Ra St. Brown",
    "Puka Nacua",
    "Jahmyr Gibbs",
    "Bijan Robinson",
    "Marvin Harrison Jr.",
    "Malik Nabers",
    "Rome Odunze",
    "Ashton Jeanty",
    "Cam Ward",
    "Travis Hunter",
    "Tetairoa McMillan",
    "Cam Skattebo"
  ],
  "NBA": [
    "Shai Gilgeous-Alexander",
    "Luka Doncic",
    "Giannis Antetokounmpo",
    "Jayson Tatum",
    "Nikola Jokic",
    "Joel Embiid",
    "Anthony Edwards",
    "Donovan Mitchell",
    "Devin Booker",
    "Stephen Curry",
    "LeBron James",
    "Kevin Durant",
    "Jalen Brunson",
    "Tyrese Haliburton",
    "Anthony Davis",
    "Ja Morant",
    "Trae Young",
    "Jaylen Brown",
    "Damian Lillard",
    "De'Aaron Fox",
    "Domantas Sabonis",
    "Paolo Banchero",
    "Cade Cunningham",
    "Scottie Barnes",
    "LaMelo Ball",
    "Zion Williamson",
    "Kyrie Irving",
    "James Harden",
    "Victor Wembanyama",
    "Chet Holmgren",
    "Amen Thompson",
    "Jalen Williams",
    "Cooper Flagg",
    "Dylan Harper",
    "Ace Bailey",
    "VJ Edgecombe",
    "Kon Knueppel",
    "Zaccharie Risacher",
    "Stephon Castle"
  ],
  "MLB": [
    "Aaron Judge",
    "Shohei Ohtani",
    "Juan Soto",
    "Kyle Schwarber",
    "Pete Alonso",
    "Yordan Alvarez",
    "Matt Olson",
    "Ronald Acuna Jr.",
    "Mookie Betts",
    "Freddie Freeman",
    "Bryce Harper",
    "Mike Trout",
    "Fernando Tatis Jr.",
    "Rafael Devers",
    "Austin Riley",
    "Vladimir Guerrero Jr.",
    "Jose Ramirez",
    "Manny Machado",
    "Corey Seager",
    "Gunnar Henderson",
    "Bobby Witt Jr.",
    "Julio Rodriguez",
    "Francisco Lindor",
    "Trea Turner",
    "Marcus Semien",
    "Adley Rutschman",
    "Paul Skenes",
    "Elly De La Cruz",
    "Jackson Chourio",
    "Jackson Merrill",
    "Junior Caminero",
    "James Wood",
    "Wyatt Langford",
    "Jackson Holliday",
    "Roman Anthony",
    "Jac Caglianone",
    "Nick Kurtz",
    "Kristian Campbell"
  ]
}

const SPORT_WORD: Record<OpportunitySport, string> = { NFL: 'football', NBA: 'basketball', MLB: 'baseball' }

export interface FeedEnv extends EbayBrowseEnv, EbaySoldEnv, CardHedgeEnv {}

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
  gradeLabel: string
  compAverage: number | null
  saleCount: number
  discountPct: number | null
  sales: Array<{ title: string; price: number; soldAt: string | null; url: string; platform?: string }>
}

export type FeedSectionId = 'endingSoon' | 'underComps' | 'bidWars' | 'underRadar' | 'rareFinds' | 'budget'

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

interface ListingsBlob {
  players: Record<string, { at: number; listings: StoredListing[] }>
}

interface CompsBlob {
  cards: Record<string, { at: number; sales: SoldSale[] }>
}

interface CursorBlob {
  index: number
  lastRunAt?: number
  lastError?: string | null
}

async function readJson<T>(env: FeedEnv, key: string, fallback: T): Promise<T> {
  const store = env.SLABORRAW_KV
  if (!store) return fallback
  try {
    const raw = await store.get(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

async function writeJson(env: FeedEnv, key: string, value: unknown) {
  const store = env.SLABORRAW_KV
  if (!store) return
  await store.put(key, JSON.stringify(value))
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

function tileFrom(listing: StoredListing, card: ParsedListingCard, sport: OpportunitySport, sales: SoldSale[] | undefined, now: number, hedgeSalesFor?: (listing: StoredListing, card: ParsedListingCard) => SoldSale[] | null): FeedTile {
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
    gradeLabel: card.grade.label,
    compAverage: average,
    saleCount: exact.length,
    discountPct: discount,
    sales: exact.slice(0, 12).map((sale) => ({ title: sale.title, price: sale.price, soldAt: sale.soldAt, url: sale.url, platform: sale.platform })),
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
  const underComps = dedupe(live.filter((tile) => tile.discountPct != null && tile.discountPct > 0 && tile.saleCount >= MIN_COMP_SALES).sort((a, b) => (b.discountPct ?? 0) - (a.discountPct ?? 0)))
  const bidWars = dedupe([...auctions].sort((a, b) => (b.bidCount ?? 0) - (a.bidCount ?? 0) || endMs(a) - endMs(b)))
  const underRadar = dedupe(auctions.filter((tile) => (tile.bidCount ?? 0) <= 2).sort((a, b) => endMs(a) - endMs(b)))
  const rareFinds = dedupe(live.filter((tile) => {
    const denom = serialDenominator(tile.serial)
    return tile.isAuto || (denom != null && denom <= 25)
  }).sort((a, b) => endMs(a) - endMs(b) || a.total - b.total))
  const budget = dedupe(live.filter((tile) => tile.total >= 200 && tile.total <= 500).sort((a, b) => {
    const da = a.discountPct ?? -1000
    const db = b.discountPct ?? -1000
    return db - da || a.total - b.total
  }))
  const section = (id: FeedSectionId, title: string, subtitle: string, items: FeedTile[]): FeedSection => ({
    id, title, subtitle, count: items.length, items: items.slice(0, MAX_SECTION),
  })
  return [
    section('endingSoon', 'Ending Soon', 'Auctions ending within 6 hours.', endingSoon),
    section('underComps', 'Under Comps', 'Priced under real sales of the exact card.', underComps),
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

interface RateBlob {
  minute: number
  minuteCount: number
  day: string
  dayCount: number
  blockedUntil?: number
}

interface PlayerCursor {
  index: number
  coverage: Record<string, number>
  rate: RateBlob
  lastRunAt?: number
  lastError?: string | null
}

const HEDGE_ID_MISS_TTL_MS = 3 * 24 * 60 * 60 * 1000
const HEDGE_COMP_TTL_MS = 8 * 60 * 60 * 1000
/** Plan limit: 10 requests/minute and 5,000/day. Leave room for other jobs using the same key. */
const HEDGE_PER_MINUTE = 5
const HEDGE_PER_DAY = 2500
const HEDGE_CALLS_PER_RUN = 2
const PLAYER_CURSOR_KEY = 'deals-feed:playercursor:v1'
const ALTERED = /\b(altered|authentic|auth)\b/i

export function playerStoreKey(sport: OpportunitySport, player: string): string {
  return 'deals-player:v1:' + sport + ':' + encodeURIComponent(player.toLowerCase())
}

type Candidate = { listing: StoredListing; card: ParsedListingCard; identity: string; key: string; rank: number }

async function fillPlayerCardHedge(env: FeedEnv, sport: OpportunitySport, store: PlayerStore, candidates: Candidate[], rate: RateBlob, now: number): Promise<number> {
  if (!env.CARDHEDGER_API_KEY) return 0
  let calls = 0
  const syncRate = () => {
    const minute = Math.floor(Date.now() / 60000)
    const day = new Date().toISOString().slice(0, 10)
    if (rate.minute !== minute) { rate.minute = minute; rate.minuteCount = 0 }
    if (rate.day !== day) { rate.day = day; rate.dayCount = 0 }
  }
  const canCall = () => {
    syncRate()
    return Date.now() >= (rate.blockedUntil ?? 0) && calls < HEDGE_CALLS_PER_RUN && rate.minuteCount < HEDGE_PER_MINUTE && rate.dayCount < HEDGE_PER_DAY
  }
  const count = () => { calls += 1; rate.minuteCount += 1; rate.dayCount += 1 }
  const stopForLimit = (limited: boolean) => {
    if (limited) rate.blockedUntil = (Math.floor(Date.now() / 60000) + 1) * 60000
    return limited
  }

  const byKey = new Map<string, Candidate>()
  for (const c of candidates) {
    if (ALTERED.test(c.listing.title)) continue
    const prev = byKey.get(c.key)
    if (!prev || (store.certs[c.listing.id]?.cert && !store.certs[prev.listing.id]?.cert) ||
        (!(store.certs[prev.listing.id]?.cert) && c.rank < prev.rank)) byKey.set(c.key, c)
  }
  // Finish matches started on a previous run; otherwise check ending-soon auctions first.
  const pending = (c: Candidate) => Number(Boolean(store.ids[c.key]?.cardId && !store.comps[c.key]))
  const ordered = [...byKey.values()].sort((a, b) => pending(b) - pending(a) || a.rank - b.rank)

  for (const cand of ordered) {
    if (!canCall()) break
    const comp = store.comps[cand.key]
    if (comp && now - comp.at < HEDGE_COMP_TTL_MS) continue
    const expected = hedgeGrade(cand.card)
    const certInfo = store.certs[cand.listing.id]
    if (cand.card.grade.slabbed && certInfo?.cert && certInfo.grader && certInfo.grader !== 'TAG') {
      count()
      const res = await hedgeCompsByCert(env, certInfo.cert, certInfo.grader, expected)
      if (stopForLimit(res.rateLimited)) break
      if (res.ok && res.sales.length) {
        store.comps[cand.key] = { at: Date.now(), sales: res.sales.slice(0, 40), via: 'cert' }
        continue
      }
      if (!canCall()) break
    }
    let id = store.ids[cand.key]
    if (id && !id.cardId && now - id.at >= HEDGE_ID_MISS_TTL_MS) { delete store.ids[cand.key]; continue }
    if (!id) {
      count()
      const res = await searchHedgeCards(env, cand.card, sport)
      if (stopForLimit(res.rateLimited)) break
      if (!res.ok) continue
      const pick = pickExactHedgeCard(cand.listing.title, cand.card, res.data?.cards ?? [])
      id = { at: Date.now(), cardId: pick?.card_id ?? null }
      store.ids[cand.key] = id
    }
    if (!id.cardId) continue
    if (!canCall()) break
    count()
    const res = await hedgeComps(env, id.cardId, expected)
    if (stopForLimit(res.rateLimited)) break
    if (res.ok) store.comps[cand.key] = { at: Date.now(), sales: res.sales.slice(0, 40), via: 'card' }
  }
  return calls
}

export async function readSportFeed(env: FeedEnv, sport: OpportunitySport): Promise<SportFeed | null> {
  return readJson<SportFeed | null>(env, 'deals-feed:v1:' + sport, null)
}

/**
 * One step for both manual refresh and cron. Each invocation reads and updates one player's data,
 * then replaces only that player's tiles in the saved sport feed.
 */
export async function runFeedStep(env: FeedEnv): Promise<{ processed: string[]; error: string | null; cardHedgeCalls?: number; certs?: unknown }> {
  if (!ebayProductionReady(env)) return { processed: [], error: 'eBay production keys not configured' }
  const all = jobs()
  if (!all.length) return { processed: [], error: null }
  const cursor = await readJson<PlayerCursor | null>(env, PLAYER_CURSOR_KEY, null)
  if (!cursor) return { processed: [], error: 'Deals player storage is not initialized' }
  const index = ((cursor.index % all.length) + all.length) % all.length
  const job = all[index]!
  const { sport, player } = job
  const jobId = sport + ':' + player
  cursor.index = (index + 1) % all.length

  const [stored, token] = await Promise.all([
    readJson<PlayerStore | null>(env, playerStoreKey(sport, player), null),
    applicationToken(env),
  ])
  if (!token) return { processed: [], error: 'eBay application token failed' }
  const store: PlayerStore = stored ?? { at: 0, listings: [], fanatics: {}, ids: {}, comps: {}, certs: {} }
  const now = Date.now()
  const query = player + ' ' + SPORT_WORD[sport]
  const [auctions, bins] = await Promise.all([
    searchFeedListings(env, token, query, 'auction', { minPrice: MIN_PRICE, endsBeforeMs: now + AUCTION_WINDOW_MS, nowMs: now }),
    searchFeedListings(env, token, query, 'bin', { minPrice: MIN_PRICE }),
  ])
  let error: string | null = null
  if (auctions.error && bins.error) {
    error = auctions.error
  } else {
    const merged = new Map<string, StoredListing>()
    // If only one of the two searches failed, keep that format's previous listings.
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

  // Check at most one slab per run for a grading certificate in the eBay item specifics.
  let certs = { lookedUp: 0, withCert: 0 }
  const unchecked = prioritized.find((c) => c.card.grade.slabbed && !store.certs[c.listing.id])
  if (unchecked) {
    const record = await fetchItemCert(env, token, unchecked.listing.id, unchecked.listing.title)
    certs = { lookedUp: 1, withCert: record?.cert ? 1 : 0 }
    if (record) store.certs[unchecked.listing.id] = { cert: record.cert, grader: record.grader }
  }

  const rate = cursor.rate
  let cardHedgeCalls = 0
  try {
    cardHedgeCalls = await fillPlayerCardHedge(env, sport, store, prioritized, rate, Date.now())
  } catch (e) {
    console.error('Card Hedge fill failed', e instanceof Error ? e.message : 'unknown error')
  }

  // Fanatics fallback for cards without enough Card Hedge sales.
  const budget = { used: 0, max: 4 }
  const seen = new Set<string>()
  let fallbackLookups = 0
  for (const c of prioritized) {
    if (budget.used >= budget.max || fallbackLookups >= 2) break
    if (seen.has(c.identity)) continue
    seen.add(c.identity)
    const h = store.comps[c.key]
    if (h && now - h.at < 24 * 60 * 60 * 1000 && salesInWindow(h.sales, now).length >= MIN_COMP_SALES) continue
    const hit = store.fanatics[c.identity]
    if (hit && now - hit.at < COMP_TTL_MS) continue
    fallbackLookups += 1
    try {
      const sold = await lookupExactEbaySales(c.card, env, c.card, budget)
      if (!sold.blocked) store.fanatics[c.identity] = { at: Date.now(), sales: sold.sales.slice(0, 40) }
    } catch {
      // Keep previously cached real sales.
    }
  }

  const hedgeCache = new Map<string, SoldSale[]>()
  const newTiles: Record<CardHold, FeedTile[]> = { raw: [], slab: [] }
  for (const c of candidates) {
    newTiles[holdOf(c.card)].push(tileFrom(c.listing, c.card, sport, store.fanatics[c.identity]?.sales, now, () => {
      if (!c.card.grade.slabbed && ALTERED.test(c.listing.title)) return null
      const entry = store.comps[c.key]
      if (!entry || now - entry.at > 24 * 60 * 60 * 1000) return null
      let sales = hedgeCache.get(c.key)
      if (!sales) {
        sales = salesInWindow(entry.sales, now).filter((sale) => !/\b(lot|reprint|altered)\b/i.test(sale.title))
        hedgeCache.set(c.key, sales)
      }
      return sales
    }))
  }

  // Drop unused cached data, but retain identity mappings so a card is not searched for again.
  const activeIds = new Set(store.listings.map((l) => l.id))
  for (const id of Object.keys(store.certs)) if (!activeIds.has(id)) delete store.certs[id]
  for (const [key, entry] of Object.entries(store.fanatics)) if (now - entry.at >= 24 * 60 * 60 * 1000) delete store.fanatics[key]
  for (const [key, entry] of Object.entries(store.comps)) if (now - entry.at >= 24 * 60 * 60 * 1000) delete store.comps[key]

  cursor.coverage[jobId] = store.at
  const previous = await readSportFeed(env, sport)
  const holds = {} as SportFeed['holds']
  for (const hold of FEED_HOLDS) {
    const tiles = new Map<string, FeedTile>()
    for (const section of previous?.holds[hold]?.sections ?? []) {
      for (const tile of section.items) {
        if (tile.player === player) continue
        const at = cursor.coverage[sport + ':' + tile.player]
        if (at !== undefined && now - at >= LISTING_TTL_MS) continue
        tiles.set(tile.id, tile)
      }
    }
    for (const tile of newTiles[hold]) tiles.set(tile.id, tile)
    holds[hold] = { sections: buildSections([...tiles.values()], now) }
  }
  const feed: SportFeed = {
    sport,
    updatedAt: new Date().toISOString(),
    playersTotal: FEED_PLAYERS[sport].length,
    playersCovered: FEED_PLAYERS[sport].filter((p) => {
      const at = cursor.coverage[sport + ':' + p]
      return at !== undefined && at > 0 && now - at < LISTING_TTL_MS
    }).length,
    holds,
  }
  cursor.lastRunAt = Date.now()
  cursor.lastError = error
  await Promise.all([
    writeJson(env, playerStoreKey(sport, player), store),
    writeJson(env, 'deals-feed:v1:' + sport, feed),
    writeJson(env, PLAYER_CURSOR_KEY, cursor),
  ])
  return { processed: [jobId], error, cardHedgeCalls, certs }
}
