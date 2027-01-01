import { applicationToken, searchFeedListings, ebayProductionReady, type EbayBrowseEnv, type FeedListing } from './ebayBrowse'
import { lookupExactEbaySales } from './exactEbaySold'
import { qualifyingExactSales, averageSales, discountPct, MIN_COMP_SALES } from './opportunityDeals'
import { parseListingCard, cardIdentityKey, exactCardLabel, type CardHold, type OpportunitySport, type ParsedListingCard } from './opportunityParse'
import type { SoldSale, EbaySoldEnv } from './soldComps'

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

export interface FeedEnv extends EbayBrowseEnv, EbaySoldEnv {}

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
  sales: Array<{ title: string; price: number; soldAt: string | null; url: string }>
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

function tileFrom(listing: StoredListing, card: ParsedListingCard, sport: OpportunitySport, sales: SoldSale[] | undefined, now: number): FeedTile {
  const shipping = listing.shipping ?? 0
  const total = Math.round((listing.price + shipping) * 100) / 100
  const exact = sales ? qualifyingExactSales(sales, card, now, listing.title) : []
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
    sales: exact.slice(0, 12).map((sale) => ({ title: sale.title, price: sale.price, soldAt: sale.soldAt, url: sale.url })),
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

async function rebuildSportFeed(env: FeedEnv, sport: OpportunitySport, listings: ListingsBlob, comps: CompsBlob, now: number) {
  const holds = {} as SportFeed['holds']
  let covered = 0
  for (const player of FEED_PLAYERS[sport]) {
    const entry = listings.players[player]
    if (entry && now - entry.at < LISTING_TTL_MS) covered += 1
  }
  const tilesByHold: Record<CardHold, FeedTile[]> = { raw: [], slab: [] }
  for (const player of FEED_PLAYERS[sport]) {
    const entry = listings.players[player]
    if (!entry || now - entry.at >= LISTING_TTL_MS) continue
    for (const listing of entry.listings) {
      if (listing.shipping == null) continue
      const card = parseListingCard(listing.title, player, sport)
      if (!card) continue
      const comp = comps.cards[cardIdentityKey(card)]
      tilesByHold[holdOf(card)].push(tileFrom(listing, card, sport, comp?.sales, now))
    }
  }
  for (const hold of FEED_HOLDS) holds[hold] = { sections: buildSections(tilesByHold[hold], now) }
  const feed: SportFeed = {
    sport,
    updatedAt: new Date(now).toISOString(),
    playersTotal: FEED_PLAYERS[sport].length,
    playersCovered: covered,
    holds,
  }
  await writeJson(env, `deals-feed:v1:${sport}`, feed)
  return feed
}

export async function readSportFeed(env: FeedEnv, sport: OpportunitySport): Promise<SportFeed | null> {
  return readJson<SportFeed | null>(env, `deals-feed:v1:${sport}`, null)
}

/** One cron step: refresh a slice of players' listings, fill missing comps, rebuild every sport feed. */
export async function runFeedStep(env: FeedEnv): Promise<{ processed: string[]; error: string | null }> {
  if (!ebayProductionReady(env)) return { processed: [], error: 'eBay production keys not configured' }
  const now = Date.now()
  let used = 0
  const cursor = await readJson<CursorBlob>(env, 'deals-feed:cursor:v1', { index: 0 })
  used += 1
  const all = jobs()
  const token = await applicationToken(env)
  used += 1
  if (!token) return { processed: [], error: 'eBay application token failed' }

  const listingsBySport = new Map<OpportunitySport, ListingsBlob>()
  const compsBySport = new Map<OpportunitySport, CompsBlob>()
  const dirtyListings = new Set<OpportunitySport>()
  const dirtyComps = new Set<OpportunitySport>()
  const loadSport = async (sport: OpportunitySport) => {
    if (!listingsBySport.has(sport)) {
      const loaded = await readJson<ListingsBlob>(env, `deals-feed:listings:v1:${sport}`, { players: {} })
      for (const [name, entry] of Object.entries(loaded.players)) {
        const kept = entry.listings.filter((listing) => listing.shipping != null && parseListingCard(listing.title, name, sport))
        if (kept.length !== entry.listings.length) {
          entry.listings = kept
          dirtyListings.add(sport)
        }
      }
      listingsBySport.set(sport, loaded)
      compsBySport.set(sport, await readJson<CompsBlob>(env, `deals-feed:comps:v2:${sport}`, { cards: {} }))
      used += 2
    }
  }

  const processed: string[] = []
  let index = all.length ? cursor.index % all.length : 0
  let error: string | null = null
  // Leave room for comp lookups, blob writes and three feed writes.
  while (processed.length < 6 && used + 2 + 12 <= RUN_BUDGET) {
    const job = all[index]!
    await loadSport(job.sport)
    const query = `${job.player} ${SPORT_WORD[job.sport]}`
    const auctions = await searchFeedListings(env, token, query, 'auction', { minPrice: MIN_PRICE, endsBeforeMs: now + AUCTION_WINDOW_MS, nowMs: now })
    used += 1
    const bins = await searchFeedListings(env, token, query, 'bin', { minPrice: MIN_PRICE })
    used += 1
    if (auctions.error && bins.error) {
      error = auctions.error
    } else {
      const merged = new Map<string, StoredListing>()
      for (const listing of [...auctions.listings, ...bins.listings]) {
        if (!merged.has(listing.id)) merged.set(listing.id, { ...listing, player: job.player })
      }
      // Keep only listings the feed can use (known shipping, parses to a card) so the stored blobs stay small.
      const usable = [...merged.values()].filter((listing) => listing.shipping != null && parseListingCard(listing.title, job.player, job.sport))
      listingsBySport.get(job.sport)!.players[job.player] = { at: Date.now(), listings: usable.slice(0, 300) }
      dirtyListings.add(job.sport)
    }
    processed.push(`${job.sport}:${job.player}`)
    index = (index + 1) % all.length
  }

  // Comps: rotate which sport goes first, and walk every watched player's stored listings,
  // so sports that were not refreshed this run still get their comps filled.
  const budget = { used: 0, max: Math.max(0, RUN_BUDGET - used - 12) }
  const compCursor = await readJson<{ index: number }>(env, 'deals-feed:compcursor:v1', { index: 0 })
  const sportOrder = FEED_SPORTS.map((_, i) => FEED_SPORTS[(compCursor.index + i) % FEED_SPORTS.length]!)
  // One sport per run keeps parsing within the CPU limit; the cursor rotates sports.
  outer: for (const sport of sportOrder.slice(0, 1)) {
    if (!listingsBySport.has(sport)) {
      listingsBySport.set(sport, await readJson<ListingsBlob>(env, `deals-feed:listings:v1:${sport}`, { players: {} }))
      compsBySport.set(sport, await readJson<CompsBlob>(env, `deals-feed:comps:v2:${sport}`, { cards: {} }))
    }
    const blob = listingsBySport.get(sport)!
    const comps = compsBySport.get(sport)!
    // Auctions ending soonest first, then Buy It Now, so Under Comps fills for live auctions first.
    const candidates: Array<{ card: ParsedListingCard; key: string; rank: number }> = []
    const seenKeys = new Set<string>()
    for (const player of FEED_PLAYERS[sport]) {
      const entry = blob.players[player]
      if (!entry) continue
      for (const listing of entry.listings) {
        const card = parseListingCard(listing.title, player, sport)
        if (!card || listing.shipping == null) continue
        const key = cardIdentityKey(card)
        if (seenKeys.has(key)) continue
        seenKeys.add(key)
        const end = listing.endsAt ? Date.parse(listing.endsAt) : Number.NaN
        const rank = listing.format === 'auction' && Number.isFinite(end) ? end : Number.POSITIVE_INFINITY
        candidates.push({ card, key, rank })
      }
    }
    candidates.sort((a, b) => a.rank - b.rank)
    for (const candidate of candidates) {
      if (budget.used >= budget.max) break outer
      const hit = comps.cards[candidate.key]
      if (hit && Date.now() - hit.at < COMP_TTL_MS) continue
      const before = budget.used
      const sold = await lookupExactEbaySales(candidate.card, env, candidate.card, budget)
      if (budget.used === before) budget.used += 1
      if (!sold.blocked) {
        comps.cards[candidate.key] = { at: Date.now(), sales: sold.sales.slice(0, 40) }
        dirtyComps.add(sport)
      }
    }
  }
  await writeJson(env, 'deals-feed:compcursor:v1', { index: (compCursor.index + 1) % FEED_SPORTS.length })

  for (const sport of dirtyListings) await writeJson(env, `deals-feed:listings:v1:${sport}`, listingsBySport.get(sport))
  for (const sport of dirtyComps) {
    const comps = compsBySport.get(sport)!
    for (const [key, entry] of Object.entries(comps.cards)) {
      if (Date.now() - entry.at >= COMP_TTL_MS) delete comps.cards[key]
    }
    await writeJson(env, `deals-feed:comps:v2:${sport}`, comps)
  }
  // Rebuild only sports touched this run (plus one rotating sport) to stay within the CPU limit.
  const rebuild = new Set<OpportunitySport>([...dirtyListings, ...dirtyComps])
  rebuild.add(FEED_SPORTS[index % FEED_SPORTS.length]!)
  for (const sport of rebuild) {
    const listings = listingsBySport.get(sport) ?? await readJson<ListingsBlob>(env, `deals-feed:listings:v1:${sport}`, { players: {} })
    const comps = compsBySport.get(sport) ?? await readJson<CompsBlob>(env, `deals-feed:comps:v2:${sport}`, { cards: {} })
    await rebuildSportFeed(env, sport, listings, comps, Date.now())
  }
  await writeJson(env, 'deals-feed:cursor:v1', { index, lastRunAt: Date.now(), lastError: error } satisfies CursorBlob)
  return { processed, error }
}
