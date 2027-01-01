import { scanOpportunityPlayer } from '../api'
import { isNativeApp } from '../native'
import type { OpportunityDeal } from '../../../worker/src/opportunityDeals'
import type { CardHold, OpportunitySport } from '../../../worker/src/opportunityParse'
import type { OpportunityPlayer } from '../../config/opportunityPlayers'
import { scanPlayerOnDevice } from './deviceScan'

const CACHE_MS = 12 * 60 * 1000
const CACHE_KEY = 'slaborraw.opportunities.v1'

export interface OpportunityFeed {
  sport: OpportunitySport
  hold: CardHold
  deals: OpportunityDeal[]
  updatedAt: number
  reason: string | null
  source: string
  scanned: number
  total: number
}

interface CacheShape {
  feeds: Record<string, OpportunityFeed>
}

function feedKey(sport: OpportunitySport, hold: CardHold): string {
  return `${sport}:${hold}`
}

function readCache(): CacheShape {
  try {
    const raw = localStorage.getItem(CACHE_KEY)
    if (!raw) return { feeds: {} }
    return JSON.parse(raw) as CacheShape
  } catch {
    return { feeds: {} }
  }
}

function writeCache(cache: CacheShape) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache))
  } catch {
    // Ignore quota issues.
  }
}

export function readOpportunityFeed(sport: OpportunitySport, hold: CardHold): OpportunityFeed | null {
  return readCache().feeds[feedKey(sport, hold)] ?? null
}

export function feedIsFresh(feed: OpportunityFeed | null, now = Date.now()): boolean {
  return Boolean(feed && now - feed.updatedAt < CACHE_MS)
}

export async function refreshOpportunityFeed(options: {
  passcode: string
  sport: OpportunitySport
  hold: CardHold
  players: OpportunityPlayer[]
  playerQuery?: string
  signal?: AbortSignal
  onProgress?: (feed: OpportunityFeed) => void
}): Promise<OpportunityFeed> {
  const needle = (options.playerQuery ?? '').trim().toLowerCase()
  const players = options.players.filter((player) => !needle || player.name.toLowerCase().includes(needle))
  const deals: OpportunityDeal[] = []
  const reasons: string[] = []
  let source = 'none'
  let scanned = 0

  const publish = (reason: string | null): OpportunityFeed => {
    const feed: OpportunityFeed = {
      sport: options.sport,
      hold: options.hold,
      deals: [...deals],
      updatedAt: Date.now(),
      reason,
      source,
      scanned,
      total: players.length,
    }
    options.onProgress?.(feed)
    return feed
  }

  for (const player of players) {
    if (options.signal?.aborted) break
    let result = null as Awaited<ReturnType<typeof scanOpportunityPlayer>> | null
    try {
      result = await scanOpportunityPlayer(options.passcode, { player: player.name, sport: options.sport, hold: options.hold })
    } catch (error) {
      reasons.push(error instanceof Error ? error.message : 'Worker scan failed')
    }

    const needsDevice = !result || result.fallback === 'device' || (!result.deals.length && result.source === 'none')
    if (needsDevice && isNativeApp()) {
      const device = await scanPlayerOnDevice(player.name, options.sport, options.hold)
      if (device) result = device
    }

    if (result) {
      source = result.source !== 'none' ? result.source : source
      for (const deal of result.deals) {
        if (!deals.some((item) => item.id === deal.id)) deals.push(deal)
      }
      if (result.reason && !result.deals.length) reasons.push(`${player.name}: ${result.reason}`)
    }
    scanned += 1
    publish(deals.length ? null : reasons[0] ?? 'Scanning eBay…')
  }

  const reason = deals.length
    ? null
    : (reasons[0] || (isNativeApp()
      ? 'No eBay deals cleared the exact-comp rules.'
      : 'No deals yet. The website needs the Worker scanner and eBay Browse API keys. On iPhone, SlabOrRaw can fetch eBay pages directly.'))
  const feed = publish(reason)
  const cache = readCache()
  cache.feeds[feedKey(options.sport, options.hold)] = feed
  writeCache(cache)
  return feed
}
