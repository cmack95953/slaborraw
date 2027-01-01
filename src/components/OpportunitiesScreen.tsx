import { useEffect, useMemo, useState } from 'react'
import { RefreshCw, Search, Users } from 'lucide-react'
import { defaultPlayersFor, type OpportunitySport } from '../config/opportunityPlayers'
import { addOpportunityPlayer, loadOpportunityPlayers, removeOpportunityPlayer } from '../lib/opportunities/players'
import { feedIsFresh, readOpportunityFeed, refreshOpportunityFeed, type OpportunityFeed } from '../lib/opportunities/scan'
import { DEFAULT_MIN_DISCOUNT, filterDeals, sortBuyNow, sortEndingSoon, type OpportunityDeal } from '../../worker/src/opportunityDeals'
import type { CardHold } from '../../worker/src/opportunityParse'
import { CardImage } from './CardImage'
import { OpportunityDetail } from './OpportunityDetail'
import { Sheet } from './Sheet'

const SPORTS: OpportunitySport[] = ['NFL', 'NBA', 'MLB']

function countdown(endsAt: string | null, now: number): string {
  if (!endsAt) return 'Ending soon'
  const ms = Date.parse(endsAt) - now
  if (!Number.isFinite(ms)) return 'Ending soon'
  if (ms <= 0) return 'Ended'
  const total = Math.floor(ms / 1000)
  const days = Math.floor(total / 86400)
  const hours = Math.floor((total % 86400) / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  if (days) return `${days}d ${hours}h`
  if (hours) return `${hours}h ${minutes}m`
  return `${minutes}m ${seconds}s`
}

export function OpportunitiesScreen({
  passcode,
  demoMode,
}: {
  passcode: string
  demoMode: boolean
}) {
  const [sport, setSport] = useState<OpportunitySport>('NFL')
  const [hold, setHold] = useState<CardHold>('raw')
  const [serial, setSerial] = useState(false)
  const [auto, setAuto] = useState(false)
  const [rookie, setRookie] = useState(false)
  const [minDiscount, setMinDiscount] = useState(DEFAULT_MIN_DISCOUNT)
  const [minPrice, setMinPrice] = useState(200)
  const [maxPrice, setMaxPrice] = useState('')
  const [playerQuery, setPlayerQuery] = useState('')
  const [playersOpen, setPlayersOpen] = useState(false)
  const [newPlayer, setNewPlayer] = useState('')
  const [players, setPlayers] = useState(() => loadOpportunityPlayers('NFL'))
  const [feed, setFeed] = useState<OpportunityFeed | null>(() => readOpportunityFeed('NFL', 'raw'))
  const [busy, setBusy] = useState(false)
  const [selected, setSelected] = useState<OpportunityDeal | null>(null)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    setPlayers(loadOpportunityPlayers(sport))
    setFeed(readOpportunityFeed(sport, hold))
  }, [sport, hold])

  useEffect(() => {
    if (demoMode || !passcode) return
    const cached = readOpportunityFeed(sport, hold)
    if (feedIsFresh(cached) && !playerQuery.trim()) {
      setFeed(cached)
      return
    }
    const controller = new AbortController()
    setBusy(true)
    void refreshOpportunityFeed({
      passcode,
      sport,
      hold,
      players: loadOpportunityPlayers(sport),
      playerQuery,
      signal: controller.signal,
      onProgress: setFeed,
    }).then((next) => {
      if (!controller.signal.aborted) setFeed(next)
    }).finally(() => {
      if (!controller.signal.aborted) setBusy(false)
    })
    return () => controller.abort()
  }, [sport, hold, passcode, demoMode, playerQuery])

  const visible = useMemo(() => {
    const deals = feed?.deals ?? []
    return filterDeals(deals, {
      serial,
      auto,
      rookie,
      minDiscount,
      minPrice,
      maxPrice: maxPrice ? Number(maxPrice) : null,
      playerQuery,
    }, hold)
  }, [feed, serial, auto, rookie, minDiscount, minPrice, maxPrice, playerQuery, hold])

  const auctions = sortEndingSoon(visible.filter((deal) => deal.format === 'auction'))
  const bins = sortBuyNow(visible.filter((deal) => deal.format === 'bin'))

  async function refreshNow() {
    if (demoMode || !passcode || busy) return
    setBusy(true)
    try {
      const next = await refreshOpportunityFeed({
        passcode,
        sport,
        hold,
        players: loadOpportunityPlayers(sport),
        playerQuery,
        onProgress: setFeed,
      })
      setFeed(next)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-400">SlabOrRaw</p>
          <h1 className="text-xl font-semibold tracking-tight text-white">Opportunities</h1>
        </div>
        <button type="button" onClick={() => void refreshNow()} className="rounded-full border border-white/10 p-2 text-slate-200" aria-label="Refresh opportunities">
          <RefreshCw size={16} className={busy ? 'animate-spin' : ''} />
        </button>
      </div>

      <div className="grid grid-cols-3 gap-2">
        {SPORTS.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => setSport(item)}
            className={`h-11 rounded-2xl text-sm font-semibold ${sport === item ? 'bg-white text-slate-950' : 'bg-[#1e293b] text-slate-200'}`}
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
            className={`h-11 rounded-2xl text-sm font-semibold ${hold === item ? 'bg-emerald-400 text-slate-950' : 'bg-[#1e293b] text-slate-200'}`}
          >
            {item === 'raw' ? 'Raw' : 'Slabs'}
          </button>
        ))}
      </div>

      <div className="flex gap-2">
        <Chip active={serial} label="Serial /xx" onClick={() => setSerial((value) => !value)} />
        <Chip active={auto} label="Autos" onClick={() => setAuto((value) => !value)} />
        <Chip active={rookie} label="Rookie RC" onClick={() => setRookie((value) => !value)} />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <label className="text-xs text-slate-400">
          Min discount %
          <input type="number" value={minDiscount} onChange={(event) => setMinDiscount(Number(event.target.value) || 0)} className="mt-1 h-11 w-full rounded-2xl border border-white/10 bg-[#0f172a] px-3 text-sm text-white" />
        </label>
        <label className="text-xs text-slate-400">
          Player
          <span className="relative mt-1 block">
            <Search size={14} className="pointer-events-none absolute left-3 top-3.5 text-slate-500" />
            <input value={playerQuery} onChange={(event) => setPlayerQuery(event.target.value)} placeholder="Search player" className="h-11 w-full rounded-2xl border border-white/10 bg-[#0f172a] pl-8 pr-3 text-sm text-white" />
          </span>
        </label>
        <label className="text-xs text-slate-400">
          Min price
          <input type="number" value={minPrice} onChange={(event) => setMinPrice(Math.max(200, Number(event.target.value) || 200))} className="mt-1 h-11 w-full rounded-2xl border border-white/10 bg-[#0f172a] px-3 text-sm text-white" />
        </label>
        <label className="text-xs text-slate-400">
          Max price
          <input type="number" value={maxPrice} onChange={(event) => setMaxPrice(event.target.value)} placeholder="Any" className="mt-1 h-11 w-full rounded-2xl border border-white/10 bg-[#0f172a] px-3 text-sm text-white" />
        </label>
      </div>

      <button type="button" onClick={() => setPlayersOpen(true)} className="flex h-11 w-full items-center justify-center gap-2 rounded-2xl border border-white/10 text-sm font-semibold text-slate-200">
        <Users size={16} />
        Players · {players.length} watched
      </button>

      {demoMode ? <p className="rounded-2xl bg-amber-400/10 px-3 py-2 text-sm text-amber-100">Unlock with the passcode to scan live eBay listings. Demo mode does not invent deals.</p> : null}
      {busy ? <p className="text-sm text-slate-400">Scanning {feed?.scanned ?? 0} / {feed?.total ?? Math.min(players.length, 8)} players…</p> : null}
      {feed?.reason ? <p className="rounded-2xl bg-white/5 px-3 py-2 text-sm text-slate-300">{feed.reason}</p> : null}
      {feed?.setupNeeded ? (
        <p className="rounded-2xl bg-amber-400/10 px-3 py-2 text-sm text-amber-100">
          Live deals stay empty until production eBay keys are on the Worker. The app will not scrape eBay search pages for the whole watchlist.
        </p>
      ) : null}

      <section>
        <h2 className="text-sm font-semibold text-white">Ending Soon</h2>
        <p className="mt-1 text-xs text-slate-400">Auctions under comps. Current bid will likely rise.</p>
        <div className="mt-2 space-y-2">
          {auctions.map((deal) => <DealRow key={deal.id} deal={deal} now={now} onOpen={() => setSelected(deal)} />)}
          {!auctions.length ? <p className="py-4 text-center text-sm text-slate-500">{feed?.reason ? 'No auctions to show until listings and exact sold comps load.' : 'No auctions under comps right now.'}</p> : null}
        </div>
      </section>

      <section>
        <h2 className="text-sm font-semibold text-white">Buy It Now</h2>
        <p className="mt-1 text-xs text-slate-400">Fixed-price listings sorted by biggest discount.</p>
        <div className="mt-2 space-y-2">
          {bins.map((deal) => <DealRow key={deal.id} deal={deal} now={now} onOpen={() => setSelected(deal)} />)}
          {!bins.length ? <p className="py-4 text-center text-sm text-slate-500">{feed?.reason ? 'No Buy It Now deals to show until listings and exact sold comps load.' : 'No Buy It Now deals under comps right now.'}</p> : null}
        </div>
      </section>

      <OpportunityDetail deal={selected} onClose={() => setSelected(null)} />

      <Sheet open={playersOpen} title={`${sport} players`} onClose={() => setPlayersOpen(false)}>
        <form
          className="mb-3 flex gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            setPlayers(addOpportunityPlayer(sport, newPlayer))
            setNewPlayer('')
          }}
        >
          <input value={newPlayer} onChange={(event) => setNewPlayer(event.target.value)} placeholder="Add a player" className="h-11 flex-1 rounded-2xl border border-white/10 bg-[#0f172a] px-3 text-sm text-white" />
          <button type="submit" className="rounded-2xl bg-white px-3 text-sm font-semibold text-slate-950">Add</button>
        </form>
        <ul className="space-y-2">
          {players.map((player) => (
            <li key={player.name} className="flex items-center justify-between rounded-2xl bg-white/5 px-3 py-2 text-sm text-white">
              <span>{player.name}</span>
              <button type="button" onClick={() => setPlayers(removeOpportunityPlayer(sport, player.name))} className="text-xs text-slate-400">Remove</button>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-slate-500">{defaultPlayersFor(sport).length} default names. Add or remove players here; the list stays on this phone.</p>
      </Sheet>
    </div>
  )
}

function Chip({ active, label, onClick }: { active: boolean; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`h-11 flex-1 rounded-2xl text-sm font-semibold ${active ? 'bg-emerald-400 text-slate-950' : 'bg-[#1e293b] text-slate-100'}`}
    >
      {label}
    </button>
  )
}

function DealRow({ deal, now, onOpen }: { deal: OpportunityDeal; now: number; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className="flex w-full gap-3 rounded-[22px] border border-white/8 bg-[#1e293b] p-3 text-left">
      <div className="h-20 w-14 shrink-0 overflow-hidden rounded-xl bg-[#0f172a]">
        <CardImage src={deal.imageUrl} alt="" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <p className="truncate text-sm font-semibold text-white">{deal.player}</p>
          <span className="rounded-full bg-[#0f172a] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-300">eBay</span>
        </div>
        <p className="mt-0.5 line-clamp-2 text-xs text-slate-400">{deal.cardLabel}</p>
        <p className="mt-1 text-xs text-slate-300">{deal.gradeLabel}</p>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          <span className="font-semibold text-white">${deal.total.toFixed(0)}</span>
          <span className="text-slate-400">comp ${deal.compAverage.toFixed(0)}</span>
          <span className="font-semibold text-emerald-300">{deal.discountPct}% under</span>
          {deal.format === 'auction' ? <span className="text-amber-200">{countdown(deal.endsAt, now)}</span> : null}
        </div>
      </div>
    </button>
  )
}
