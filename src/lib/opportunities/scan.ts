import { fetchOpportunityStatus, scanOpportunityPlayer } from '../api'
import { isNativeApp } from '../native'
import type { OpportunityDeal } from '../../../worker/src/opportunityDeals'
import type { CardHold, OpportunitySport } from '../../../worker/src/opportunityParse'
import type { OpportunityPlayer } from '../../config/opportunityPlayers'
import { DEALS_SETUP_REASON } from '../../../worker/src/opportunities'
import { completeSoldOnDevice, deviceEbayChallenged } from './deviceScan'

const CACHE_MS = 12 * 60 * 1000
const CACHE_KEY = 'slaborraw.opportunities.v2'
const MAX_PLAYERS_PER_REFRESH = 8

export interface OpportunityFeed {
  sport: OpportunitySport
  hold: CardHold
  deals: OpportunityDeal[]
  updatedAt: number
  reason: string | null
  source: string
  scanned: number
  total: number
  setupNeeded?: boolean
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
  const watched = options.players.filter((player) => !needle || player.name.toLowerCase().includes(needle))
  const players = needle ? watched : watched.slice(0, MAX_PLAYERS_PER_REFRESH)
  const deals: OpportunityDeal[] = []
  const reasons: string[] = []
  let source = 'none'
  let scanned = 0
  let setupNeeded = false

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
      setupNeeded,
    }
    options.onProgress?.(feed)
    return feed
  }

  try {
    const status = await fetchOpportunityStatus(options.passcode)
    if (!status.browseOk || status.ebayEnv !== 'production') {
      setupNeeded = true
      const reason = status.browseError
        ? `${DEALS_SETUP_REASON} (${status.browseError})`
        : DEALS_SETUP_REASON
      const feed = publish(reason)
      const cache = readCache()
      cache.feeds[feedKey(options.sport, options.hold)] = feed
      writeCache(cache)
      return feed
    }
  } catch (error) {
    setupNeeded = true
    const feed = publish(error instanceof Error ? error.message : 'Could not check eBay Browse API status.')
    return feed
  }

  for (const player of players) {
    if (options.signal?.aborted) break
    if (deviceEbayChallenged()) {
      reasons.push('eBay challenged the phone fetch. Stopped scanning so the rest of the watchlist is not blocked.')
      break
    }
    let result = null as Awaited<ReturnType<typeof scanOpportunityPlayer>> | null
    try {
      result = await scanOpportunityPlayer(options.passcode, { player: player.name, sport: options.sport, hold: options.hold })
    } catch (error) {
      reasons.push(error instanceof Error ? error.message : 'Worker scan failed')
    }

    if (result?.fallback === 'sold' && isNativeApp()) {
      result = await completeSoldOnDevice(result)
    }

    if (result) {
      source = result.source !== 'none' ? result.source : source
      for (const deal of result.deals) {
        if (!deals.some((item) => item.id === deal.id)) deals.push(deal)
      }
      if (result.reason && !result.deals.length) reasons.push(`${player.name}: ${result.reason}`)
      if (result.reason && /challenged|Browse API keys|EBAY_ENV/i.test(result.reason) && !result.deals.length && result.source === 'none' && !result.listingCount) {
        setupNeeded = /Browse API keys|EBAY_ENV/i.test(result.reason)
        scanned += 1
        publish(reasons[0] ?? result.reason)
        break
      }
      if (result.reason && /challenged/i.test(result.reason)) {
        scanned += 1
        publish(deals.length ? null : reasons[0] ?? result.reason)
        break
      }
    }
    scanned += 1
    publish(deals.length ? null : reasons[0] ?? 'Scanning eBay…')
  }

  const leftover = watched.length - players.length
  const reason = deals.length
    ? (leftover > 0 ? `Showing deals from the first ${players.length} watched players. Refresh to continue.` : null)
    : (reasons[0] || 'No deals yet. Listings need the eBay Browse API, and a deal still needs 3 exact sold comps of the same card.')
  const feed = publish(reason)
  const cache = readCache()
  cache.feeds[feedKey(options.sport, options.hold)] = feed
  writeCache(cache)
  return feed
}
