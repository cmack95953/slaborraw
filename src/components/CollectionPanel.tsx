import { useMemo, useState } from 'react'
import { formatMoney } from '../lib/roi'
import { changeSinceLastRefresh, heldGradeLabel, latestPriceUpdate, priceForHolding } from '../lib/collection'
import { updatedLabel } from '../lib/relativeTime'
import { REFRESH_CONFIRM_AFTER, REFRESH_COST_PER_CARD } from '../config'
import type { QueueCard } from '../types'
import { SwipeRow } from './SwipeRow'

type SortKey = 'value' | 'date' | 'name'

export function CollectionPanel({
  cards,
  refreshing,
  refreshDone,
  refreshTotal,
  onOpen,
  onExport,
  onRefresh,
  onCancelRefresh,
  onRemove,
}: {
  cards: QueueCard[]
  refreshing: boolean
  refreshDone: number
  refreshTotal: number
  onOpen: (id: string) => void
  onExport: () => void
  onRefresh: () => void
  onCancelRefresh: () => void
  onRemove: (id: string) => void
}) {
  const [query, setQuery] = useState('')
  const [kind, setKind] = useState<'all' | 'pokemon' | 'sports'>('all')
  const [sort, setSort] = useState<SortKey>('value')
  const [confirmOpen, setConfirmOpen] = useState(false)

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return cards
      .filter((card) => {
        const id = card.analysis?.identification
        const hay = `${id?.playerOrPokemon ?? card.previewName ?? ''} ${id?.setName ?? ''}`.toLowerCase()
        if (needle && !hay.includes(needle)) return false
        if (kind === 'pokemon' && id?.sportOrCategory !== 'Pokemon') return false
        if (kind === 'sports' && (!id || id.sportOrCategory === 'Pokemon')) return false
        return true
      })
      .sort((a, b) => {
        if (sort === 'name') {
          return (a.analysis?.identification.playerOrPokemon ?? '').localeCompare(b.analysis?.identification.playerOrPokemon ?? '')
        }
        if (sort === 'date') return b.createdAt - a.createdAt
        return (priceForHolding(b) ?? -1) * b.quantity - (priceForHolding(a) ?? -1) * a.quantity
      })
  }, [cards, kind, query, sort])

  const total = cards.reduce((sum, card) => sum + (priceForHolding(card) ?? 0) * card.quantity, 0)
  const count = cards.reduce((sum, card) => sum + card.quantity, 0)
  const upside = cards.reduce((sum, card) => {
    const held = priceForHolding(card)
    const psa10 = card.analysis?.comps.psa10.average
    if (held == null || psa10 == null) return sum
    return sum + (psa10 - held) * card.quantity
  }, 0)
  const change = cards.reduce((sum, card) => sum + changeSinceLastRefresh(card) * card.quantity, 0)
  const refreshable = cards.filter((card) => card.analysis).length
  const estimatedCost = (refreshable * REFRESH_COST_PER_CARD).toFixed(2)

  function requestRefresh() {
    if (refreshing) return
    if (refreshable > REFRESH_CONFIRM_AFTER) {
      setConfirmOpen(true)
      return
    }
    onRefresh()
  }

  return (
    <section>
      <div className="rounded-[24px] border border-white/8 bg-[#1e293b] p-4">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">Total collection value</p>
        <p className="mt-1 text-4xl font-semibold tracking-tight text-white">{formatMoney(total)}</p>
        <p className="mt-1 text-xs text-slate-400">{updatedLabel(latestPriceUpdate(cards))}</p>
        <div className="mt-3 flex flex-wrap gap-3 text-sm text-slate-300">
          <span>{count} cards</span>
          <span className={change >= 0 ? 'text-emerald-300' : 'text-rose-300'}>
            {change >= 0 ? '+' : ''}
            {formatMoney(change)} since last refresh
          </span>
          <span>PSA 10 upside {formatMoney(upside)}</span>
        </div>
        <div className="mt-4 flex gap-2">
          {refreshing ? (
            <>
              <div className="flex h-11 flex-1 items-center justify-center rounded-2xl bg-white/10 text-sm font-semibold text-white">
                {refreshDone} / {refreshTotal}
              </div>
              <button type="button" onClick={onCancelRefresh} className="h-11 rounded-2xl border border-white/10 px-4 text-sm font-semibold text-white">
                Cancel
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={requestRefresh}
              disabled={!cards.length}
              className="h-11 flex-1 rounded-2xl bg-emerald-400 text-sm font-semibold text-slate-950 disabled:opacity-40"
            >
              Refresh prices
            </button>
          )}
        </div>
      </div>

      {confirmOpen ? (
        <div className="mt-3 rounded-2xl border border-amber-300/20 bg-amber-400/10 p-3">
          <p className="text-sm text-amber-50">
            Refresh {refreshable} cards? Estimated cost about ${estimatedCost}.
          </p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => {
                setConfirmOpen(false)
                onRefresh()
              }}
              className="h-10 flex-1 rounded-xl bg-emerald-400 text-sm font-semibold text-slate-950"
            >
              Refresh
            </button>
            <button type="button" onClick={() => setConfirmOpen(false)} className="h-10 rounded-xl border border-white/10 px-4 text-sm text-white">
              Keep current prices
            </button>
          </div>
        </div>
      ) : null}

      <div className="mt-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-white">Collection</h2>
        <button type="button" onClick={onExport} className="rounded-full bg-white px-3 py-2 text-xs font-semibold text-slate-950">
          Export
        </button>
      </div>
      <input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Search name or set"
        className="mt-3 h-12 w-full rounded-2xl border border-white/10 bg-[#1e293b] px-3 text-sm text-white"
      />
      <div className="mt-2 flex gap-2 overflow-x-auto">
        <Chip active={kind === 'all'} label="All" onClick={() => setKind('all')} />
        <Chip active={kind === 'sports'} label="Sports" onClick={() => setKind('sports')} />
        <Chip active={kind === 'pokemon'} label="Pokémon" onClick={() => setKind('pokemon')} />
        <Chip active={sort === 'value'} label="Value" onClick={() => setSort('value')} />
        <Chip active={sort === 'date'} label="Date" onClick={() => setSort('date')} />
        <Chip active={sort === 'name'} label="Name" onClick={() => setSort('name')} />
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2">
        {rows.map((card) => (
          <SwipeRow key={card.id} onDelete={() => onRemove(card.id)} className="rounded-2xl">
          <button type="button" onClick={() => onOpen(card.id)} className="w-full rounded-2xl bg-[#1e293b] p-2 text-left">
            <div className="relative aspect-[2.5/3.5] overflow-hidden rounded-xl bg-[#0f172a]">
              {card.images[0] ? <img src={card.images[0]} alt="" className="h-full w-full object-cover" /> : null}
              {card.stockImage ? <span className="absolute left-1 top-1 rounded bg-black/70 px-1 text-[9px] font-semibold text-slate-100">Stock image</span> : null}
            </div>
            <p className="mt-2 truncate text-sm font-semibold text-white">{card.analysis?.identification.playerOrPokemon || card.previewName}</p>
            <p className="text-xs text-slate-400">
              {heldGradeLabel(card)} · {formatMoney(priceForHolding(card))}
              {card.quantity > 1 ? ` · ×${card.quantity}` : ''}
            </p>
            <p className="mt-1 text-[11px] text-slate-500">{updatedLabel(card.priceUpdatedAt)}</p>
          </button>
          </SwipeRow>
        ))}
      </div>
      {!rows.length ? <p className="py-8 text-center text-sm text-slate-500">No cards in the collection yet.</p> : null}
    </section>
  )
}

function Chip({ active, label, onClick }: { active: boolean; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`h-9 shrink-0 rounded-full px-3 text-xs font-semibold ${active ? 'bg-emerald-400 text-slate-950' : 'bg-[#1e293b] text-slate-300'}`}
    >
      {label}
    </button>
  )
}
