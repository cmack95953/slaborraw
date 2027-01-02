import { useEffect, useMemo, useState } from 'react'
import { ExternalLink, RefreshCw, Search, Users } from 'lucide-react'
import { defaultPlayersFor, type OpportunitySport } from '../config/opportunityPlayers'
import { addOpportunityPlayer, loadOpportunityPlayers, removeOpportunityPlayer } from '../lib/opportunities/players'
import { fetchDealsFeed } from '../lib/api'
import type { FeedSection, FeedTile, SportFeed } from '../../worker/src/dealsFeed'
import { MIN_COMP_SALES } from '../../worker/src/opportunityDeals'
import type { CardHold } from '../../worker/src/opportunityParse'
import { CardImage } from './CardImage'
import { Sheet } from './Sheet'

const SPORTS: OpportunitySport[] = ['NFL', 'NBA', 'MLB', 'Pokemon']
const FEED_CACHE_PREFIX = 'slaborraw.dealsFeed.v1.'
const SIX_HOURS = 6 * 60 * 60 * 1000

function readCachedFeed(sport: OpportunitySport): SportFeed | null {
  try {
    const raw = localStorage.getItem(FEED_CACHE_PREFIX + sport)
    return raw ? (JSON.parse(raw) as SportFeed) : null
  } catch {
    return null
  }
}

function writeCachedFeed(feed: SportFeed) {
  try {
    localStorage.setItem(FEED_CACHE_PREFIX + feed.sport, JSON.stringify(feed))
  } catch {
    // Cache is best effort.
  }
}

/** "010" parses as 10. */
function parseDiscount(value: string): number {
  const parsed = Number.parseInt(value.replace(/[^0-9]/g, ''), 10)
  return Number.isFinite(parsed) ? parsed : 0
}

function countdown(endsAt: string | null, now: number): { text: string; tone: string } {
  if (!endsAt) return { text: '', tone: 'text-slate-300' }
  const ms = Date.parse(endsAt) - now
  if (!Number.isFinite(ms)) return { text: '', tone: 'text-slate-300' }
  if (ms <= 0) return { text: 'Ended', tone: 'text-slate-500' }
  const total = Math.floor(ms / 1000)
  const days = Math.floor(total / 86400)
  const hours = Math.floor((total % 86400) / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  const text = days ? `${days}d ${hours}h` : hours ? `${hours}h ${minutes}m` : `${minutes}m ${seconds}s`
  const tone = ms < 60 * 60 * 1000 ? 'text-red-400' : ms < 24 * 60 * 60 * 1000 ? 'text-orange-400' : 'text-slate-300'
  return { text, tone }
}

function money(value: number): string {
  return value >= 1000 ? `$${Math.round(value).toLocaleString('en-US')}` : `$${value.toFixed(value % 1 ? 2 : 0)}`
}

export function OpportunitiesScreen({ passcode, demoMode }: { passcode: string; demoMode: boolean }) {
  const [sport, setSport] = useState<OpportunitySport>('NFL')
  const [hold, setHold] = useState<CardHold>('raw')
  const [formatFilter, setFormatFilter] = useState<'all' | 'auction' | 'bin'>('all')
  const [serial, setSerial] = useState(false)
  const [auto, setAuto] = useState(false)
  const [rookie, setRookie] = useState(false)
  const [minDiscountText, setMinDiscountText] = useState('20')
  const minDiscount = parseDiscount(minDiscountText)
  const [minPrice, setMinPrice] = useState(200)
  const [maxPrice, setMaxPrice] = useState('')
  const [playerQuery, setPlayerQuery] = useState('')
  const [playersOpen, setPlayersOpen] = useState(false)
  const [newPlayer, setNewPlayer] = useState('')
  const [players, setPlayers] = useState(() => loadOpportunityPlayers('NFL'))
  const [feed, setFeed] = useState<SportFeed | null>(() => readCachedFeed('NFL'))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<FeedTile | null>(null)
  const [seeAll, setSeeAll] = useState<FeedSection | null>(null)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    setPlayers(loadOpportunityPlayers(sport))
    setFeed(readCachedFeed(sport))
  }, [sport])

  useEffect(() => {
    if (demoMode || !passcode) return
    const controller = new AbortController()
    setBusy(true)
    setError(null)
    fetchDealsFeed(passcode, sport, controller.signal)
      .then((next) => {
        if (controller.signal.aborted) return
        setFeed(next)
        writeCachedFeed(next)
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Could not load the deals feed')
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false)
      })
    return () => controller.abort()
  }, [sport, passcode, demoMode])

  async function refreshNow() {
    if (demoMode || !passcode || busy) return
    setBusy(true)
    setError(null)
    try {
      const next = await fetchDealsFeed(passcode, sport)
      setFeed(next)
      writeCachedFeed(next)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the deals feed')
    } finally {
      setBusy(false)
    }
  }

  const sections = useMemo(() => {
    const source = feed?.holds?.[hold]?.sections ?? []
    const needle = playerQuery.trim().toLowerCase()
    const max = maxPrice ? Number(maxPrice) : null
    const floor = Math.max(200, minPrice || 200)
    const keep = (tile: FeedTile) => {
      if (tile.total < floor) return false
      if (max != null && Number.isFinite(max) && tile.total > max) return false
      if (serial && !tile.isSerial) return false
      if (auto && !tile.isAuto) return false
      if (rookie && !tile.isRookie) return false
      if (needle && !`${tile.player} ${tile.title}`.toLowerCase().includes(needle)) return false
      if (tile.format === 'auction') {
        const end = tile.endsAt ? Date.parse(tile.endsAt) : Number.NaN
        if (!Number.isFinite(end) || end <= now - 1000 || end > Date.now() + SIX_HOURS) return false
      }
      return true
    }
    return source.map((section) => {
      const items = section.items.filter((tile) => {
        if (formatFilter !== 'all' && tile.format !== formatFilter) return false
        if (!keep(tile)) return false
        if (section.id === 'underComps') return tile.discountPct != null && tile.discountPct >= minDiscount && tile.saleCount >= MIN_COMP_SALES
        return true
      })
      return { ...section, items, count: items.length }
    })
  }, [feed, hold, formatFilter, serial, auto, rookie, minDiscount, minPrice, maxPrice, playerQuery, now])

  return (
    <div className="-mx-4 space-y-5 bg-[#0b0f14] px-4 pb-6 text-white">
      <div className="flex items-start justify-between gap-3 pt-1">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-400">SlabOrRaw</p>
          <h1 className="text-2xl font-bold tracking-tight text-white">Deals</h1>
        </div>
        <button type="button" onClick={() => void refreshNow()} className="rounded-full border border-white/10 p-2 text-slate-200" aria-label="Refresh deals">
          <RefreshCw size={16} className={busy ? 'animate-spin' : ''} />
        </button>
      </div>

      <div className="flex gap-2">
        {SPORTS.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => setSport(item)}
            className={`h-10 flex-1 rounded-full text-sm font-bold ${sport === item ? 'bg-white text-slate-950' : 'bg-[#161c24] text-slate-300'}`}
          >
            {item}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-2">
        {(['raw', 'slab'] as const).map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => setHold(item)}
            className={`h-10 rounded-2xl text-sm font-semibold ${hold === item ? 'bg-emerald-400 text-slate-950' : 'bg-[#161c24] text-slate-200'}`}
          >
            {item === 'raw' ? 'Raw' : 'Slabs'}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-3 gap-2">
        {([
          ['all', 'All'],
          ['auction', 'Auctions ≤6h'],
          ['bin', 'Buy It Now'],
        ] as const).map(([val, label]) => (
          <button
            key={val}
            type="button"
            onClick={() => setFormatFilter(val)}
            className={`h-9 rounded-xl text-xs font-semibold ${formatFilter === val ? 'bg-white/20 text-white' : 'bg-[#161c24] text-slate-400'}`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="flex gap-2">
        <Chip active={serial} label="Serial /xx" onClick={() => setSerial((value) => !value)} />
        <Chip active={auto} label="Autos" onClick={() => setAuto((value) => !value)} />
        <Chip active={rookie} label="Rookie RC" onClick={() => setRookie((value) => !value)} />
      </div>

      <details className="rounded-2xl bg-[#161c24] px-3 py-2">
        <summary className="cursor-pointer text-xs font-semibold text-slate-300">Filters · min {minDiscount}% under comps · ${Math.max(200, minPrice)}+</summary>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <label className="text-xs text-slate-400">
            Min discount %
            <input inputMode="numeric" value={minDiscountText} onChange={(event) => setMinDiscountText(event.target.value)} className="mt-1 h-11 w-full rounded-2xl border border-white/10 bg-[#0b0f14] px-3 text-sm text-white" />
          </label>
          <label className="text-xs text-slate-400">
            Player
            <span className="relative mt-1 block">
              <Search size={14} className="pointer-events-none absolute left-3 top-3.5 text-slate-500" />
              <input value={playerQuery} onChange={(event) => setPlayerQuery(event.target.value)} placeholder="Search player" className="h-11 w-full rounded-2xl border border-white/10 bg-[#0b0f14] pl-8 pr-3 text-sm text-white" />
            </span>
          </label>
          <label className="text-xs text-slate-400">
            Min price
            <input type="number" value={minPrice} onChange={(event) => setMinPrice(Math.max(200, Number(event.target.value) || 200))} className="mt-1 h-11 w-full rounded-2xl border border-white/10 bg-[#0b0f14] px-3 text-sm text-white" />
          </label>
          <label className="text-xs text-slate-400">
            Max price
            <input type="number" value={maxPrice} onChange={(event) => setMaxPrice(event.target.value)} placeholder="Any" className="mt-1 h-11 w-full rounded-2xl border border-white/10 bg-[#0b0f14] px-3 text-sm text-white" />
          </label>
        </div>
        <button type="button" onClick={() => setPlayersOpen(true)} className="mt-2 flex h-10 w-full items-center justify-center gap-2 rounded-2xl border border-white/10 text-sm font-semibold text-slate-200">
          <Users size={16} />
          Players · {players.length} watched
        </button>
      </details>

      {demoMode ? <p className="rounded-2xl bg-amber-400/10 px-3 py-2 text-sm text-amber-100">Unlock with the passcode to see live eBay listings. Demo mode does not invent deals.</p> : null}
      {error ? <p className="rounded-2xl bg-red-400/10 px-3 py-2 text-sm text-red-200">{error}</p> : null}
      {!feed && busy ? <p className="text-sm text-slate-400">Loading feed…</p> : null}
      {feed && !sections.length ? <p className="text-sm text-slate-400">The {sport} feed is still being built. Pull to refresh in a few minutes.</p> : null}

      {sections.map((section) => (
        <section key={section.id} className="space-y-2">
          <div className="flex items-end justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-lg font-bold text-white">{section.title}</h2>
              <p className="text-xs text-slate-400">
                {section.id === 'underComps' ? `At least ${minDiscount}% under real sales of the exact card.` : section.subtitle}
              </p>
            </div>
            <button type="button" onClick={() => setSeeAll(section)} className="shrink-0 text-sm font-semibold text-emerald-300">
              See All ({section.count})
            </button>
          </div>
          {section.items.length ? (
            <div className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
              {section.items.slice(0, 20).map((tile) => (
                <FeedTileCard key={`${section.id}-${tile.id}`} tile={tile} now={now} showDiscount={section.id === 'underComps'} onOpen={() => setSelected(tile)} />
              ))}
            </div>
          ) : (
            <p className="rounded-2xl bg-[#161c24] px-3 py-4 text-center text-sm text-slate-500">
              {section.id === 'underComps' ? `No ${hold === 'slab' ? 'slab' : 'raw'} listing is at least ${minDiscount}% under 2 or more exact sales from the last 180 days right now.` : 'Nothing here right now.'}
            </p>
          )}
        </section>
      ))}

      {feed?.updatedAt ? (
        <p className="text-center text-[11px] text-slate-500">
          Updated {new Date(feed.updatedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} · {feed.playersCovered}/{feed.playersTotal} watched players
        </p>
      ) : null}

      <Sheet open={Boolean(seeAll)} title={seeAll ? `${seeAll.title} (${seeAll.count})` : ''} onClose={() => setSeeAll(null)}>
        <div className="grid grid-cols-2 gap-3">
          {seeAll?.items.map((tile) => (
            <FeedTileCard key={tile.id} tile={tile} now={now} wide showDiscount={seeAll.id === 'underComps'} onOpen={() => { setSeeAll(null); setSelected(tile) }} />
          ))}
        </div>
        {seeAll && !seeAll.items.length ? <p className="py-4 text-center text-sm text-slate-500">Nothing here right now.</p> : null}
      </Sheet>

      <Sheet open={Boolean(selected)} title={selected?.player || 'Listing'} onClose={() => setSelected(null)}>
        {selected ? (
          <div className="space-y-4">
            <div className="flex gap-3">
              <div className="h-32 w-24 overflow-hidden rounded-2xl bg-[#0b0f14]">
                <CardImage src={selected.imageUrl} alt={selected.title} />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white">{selected.title}</p>
                <p className="mt-1 text-xs text-slate-400">{selected.gradeLabel} · {selected.format === 'auction' ? 'Auction' : 'Buy It Now'}</p>
                <p className="mt-2 text-xl font-bold text-white">{money(selected.total)}</p>
                <p className="text-xs text-slate-400">${selected.price.toFixed(2)} + ${selected.shipping.toFixed(2)} ship</p>
                {selected.compAverage != null && selected.discountPct != null ? (
                  <p className="mt-1 text-sm text-emerald-300">{selected.discountPct}% vs ${selected.compAverage.toFixed(2)} avg of {selected.saleCount} exact sales</p>
                ) : (
                  <p className="mt-1 text-xs text-slate-500">No exact sales comp (needs 2 or more real sales of this exact card from the last 180 days).</p>
                )}
              </div>
            </div>
            {selected.sales.length ? (
              <div>
                <h3 className="text-sm font-semibold text-white">Recent exact sales</h3>
                <ul className="mt-2 space-y-2">
                  {selected.sales.map((sale) => (
                    <li key={sale.url}>
                      <a href={sale.url} target="_blank" rel="noopener noreferrer" className="block rounded-2xl bg-white/5 px-3 py-2 text-sm text-white">
                        <span className="font-semibold">${sale.price.toFixed(2)}</span>
                        <span className="mt-0.5 block text-xs text-slate-400">{sale.soldAt || sale.title}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            <a href={selected.listingUrl} target="_blank" rel="noopener noreferrer" className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-emerald-400 text-sm font-bold text-slate-950">
              Open eBay listing <ExternalLink size={16} />
            </a>
          </div>
        ) : null}
      </Sheet>

      <Sheet open={playersOpen} title={`${sport} players`} onClose={() => setPlayersOpen(false)}>
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            if (!newPlayer.trim()) return
            setPlayers(addOpportunityPlayer(sport, newPlayer))
            setNewPlayer('')
          }}
        >
          <input value={newPlayer} onChange={(event) => setNewPlayer(event.target.value)} placeholder="Add a player" className="h-11 flex-1 rounded-2xl border border-white/10 bg-[#0f172a] px-3 text-sm text-white" />
          <button type="submit" className="h-11 rounded-2xl bg-emerald-400 px-4 text-sm font-semibold text-slate-950">Add</button>
        </form>
        <ul className="mt-3 space-y-2">
          {players.map((player) => (
            <li key={player.name} className="flex items-center justify-between rounded-2xl bg-white/5 px-3 py-2 text-sm text-white">
              <span>{player.name}</span>
              <button type="button" onClick={() => setPlayers(removeOpportunityPlayer(sport, player.name))} className="text-xs font-semibold text-slate-400">Remove</button>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-slate-500">{defaultPlayersFor(sport).length} default names. The feed covers the default watched players. Added players stay on this phone.</p>
      </Sheet>
    </div>
  )
}

function Chip({ active, label, onClick }: { active: boolean; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`h-10 flex-1 rounded-full text-sm font-semibold ${active ? 'bg-emerald-400 text-slate-950' : 'bg-[#161c24] text-slate-100'}`}
    >
      {label}
    </button>
  )
}

function FeedTileCard({ tile, now, onOpen, showDiscount, wide }: { tile: FeedTile; now: number; onOpen: () => void; showDiscount?: boolean; wide?: boolean }) {
  const time = countdown(tile.endsAt, now)
  return (
    <div className={`${wide ? 'w-full' : 'w-[168px] shrink-0'} overflow-hidden rounded-2xl bg-[#161c24]`}>
      <button type="button" onClick={onOpen} className="block w-full text-left">
        <div className="relative aspect-[3/4] w-full bg-[#0b0f14]">
          <CardImage src={tile.imageUrl} alt="" />
          {tile.serial ? (
            <span className="absolute left-2 top-2 rounded-md bg-black/70 px-1.5 py-0.5 text-[10px] font-bold text-white">{tile.serial}</span>
          ) : null}
          {tile.caseHitLabel ? (
          <span className="absolute left-2 bottom-2 rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-bold text-slate-950">{tile.caseHitLabel}</span>
        ) : null}
        {showDiscount && tile.discountPct != null ? (
            <span className="absolute right-2 top-2 rounded-md bg-emerald-400 px-1.5 py-0.5 text-[10px] font-bold text-slate-950">{tile.discountPct}% under</span>
          ) : null}
        </div>
        <div className="space-y-1 p-2.5">
          <p className="line-clamp-2 min-h-[2rem] text-xs font-semibold leading-4 text-white">{tile.title}</p>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-lg font-bold text-white">{money(tile.total)}</span>
            {tile.format === 'auction' ? <span className="text-[11px] text-slate-400">{tile.bidCount ?? 0} bid{tile.bidCount === 1 ? '' : 's'}</span> : <span className="text-[11px] text-slate-400">BIN</span>}
          </div>
          {tile.format === 'auction' && time.text ? <p className={`text-xs font-semibold ${time.tone}`}>{time.text} left</p> : null}
          {tile.seller ? (
            <p className="truncate text-[11px] text-slate-400">
              {tile.seller}{tile.sellerFeedbackPct != null ? ` · ${tile.sellerFeedbackPct}%` : ''}{tile.sellerFeedbackScore != null ? ` (${tile.sellerFeedbackScore.toLocaleString('en-US')})` : ''}
            </p>
          ) : null}
          <p className="text-[10px] font-bold tracking-wide text-slate-500">EBAY · {tile.gradeLabel}</p>
        </div>
      </button>
      <div className="px-2.5 pb-2.5">
        <a
          href={tile.listingUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex h-9 items-center justify-center gap-1 rounded-xl bg-white/10 text-xs font-bold text-white"
        >
          Comps / eBay <ExternalLink size={12} />
        </a>
      </div>
    </div>
  )
}
