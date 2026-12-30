import { useMemo, useRef, useState } from 'react'
import { computeRoi, formatMoney } from '../lib/roi'
import { computeVerdict } from '../lib/verdict'
import type { QueueCard, RoiSettings, VerdictKind } from '../types'
import { VerdictBadge } from './VerdictBadge'

type SortKey = 'date' | 'net10' | 'psa10'

export function HistoryPanel({
  cards,
  settings,
  onOpen,
  onDelete,
  onExport,
}: {
  cards: QueueCard[]
  settings: RoiSettings
  onOpen: (id: string) => void
  onDelete: (id: string) => void
  onExport: () => void
}) {
  const [query, setQuery] = useState('')
  const [verdict, setVerdict] = useState<'all' | VerdictKind>('all')
  const [kind, setKind] = useState<'all' | 'pokemon' | 'sports'>('all')
  const [sort, setSort] = useState<SortKey>('date')
  const [pendingDelete, setPendingDelete] = useState<string | null>(null)

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return cards
      .filter((card) => {
        const id = card.analysis?.identification
        const hay = `${id?.playerOrPokemon ?? card.previewName ?? ''} ${id?.setName ?? ''} ${id?.year ?? ''}`.toLowerCase()
        if (needle && !hay.includes(needle)) return false
        if (kind === 'pokemon' && id?.sportOrCategory !== 'Pokemon') return false
        if (kind === 'sports' && (!id || id.sportOrCategory === 'Pokemon')) return false
        if (verdict !== 'all') {
          if (!card.analysis) return false
          const result = computeVerdict(card.analysis, computeRoi(card.analysis, settings))
          if (result.kind !== verdict) return false
        }
        return true
      })
      .sort((a, b) => {
        if (sort === 'date') return b.createdAt - a.createdAt
        const aRoi = a.analysis ? computeRoi(a.analysis, settings) : null
        const bRoi = b.analysis ? computeRoi(b.analysis, settings) : null
        if (sort === 'net10') return (bRoi?.netPsa10 ?? -Infinity) - (aRoi?.netPsa10 ?? -Infinity)
        return (b.analysis?.comps.psa10.average ?? -Infinity) - (a.analysis?.comps.psa10.average ?? -Infinity)
      })
  }, [cards, kind, query, settings, sort, verdict])

  return (
    <section>
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-white">History</h2>
        <button type="button" onClick={onExport} className="rounded-full bg-white px-3 py-2 text-xs font-semibold text-slate-950">
          Export all
        </button>
      </div>
      <input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Search name, set, or player"
        className="mt-3 h-12 w-full rounded-2xl border border-white/10 bg-[#1e293b] px-3 text-sm text-white"
      />
      <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
        {(['all', 'GRADE', 'BORDERLINE', 'SELL_RAW'] as const).map((value) => (
          <FilterChip key={value} active={verdict === value} onClick={() => setVerdict(value)} label={value === 'all' ? 'All' : value === 'SELL_RAW' ? 'Sell raw' : value === 'BORDERLINE' ? 'Borderline' : 'Grade'} />
        ))}
      </div>
      <div className="mt-2 flex gap-2">
        <FilterChip active={kind === 'all'} onClick={() => setKind('all')} label="All cards" />
        <FilterChip active={kind === 'sports'} onClick={() => setKind('sports')} label="Sports" />
        <FilterChip active={kind === 'pokemon'} onClick={() => setKind('pokemon')} label="Pokémon" />
      </div>
      <div className="mt-2 flex gap-2">
        <FilterChip active={sort === 'date'} onClick={() => setSort('date')} label="Date" />
        <FilterChip active={sort === 'net10'} onClick={() => setSort('net10')} label="Net 10" />
        <FilterChip active={sort === 'psa10'} onClick={() => setSort('psa10')} label="PSA 10" />
      </div>
      <div className="mt-3 space-y-2">
        {rows.map((card) => {
          const roi = card.analysis ? computeRoi(card.analysis, settings) : null
          const result = card.analysis && roi ? computeVerdict(card.analysis, roi) : null
          return (
            <HistoryRow
              key={card.id}
              card={card}
              verdict={result}
              net={roi?.netPsa10 ?? null}
              onOpen={() => onOpen(card.id)}
              onAskDelete={() => setPendingDelete(card.id)}
            />
          )
        })}
        {!rows.length ? <p className="py-8 text-center text-sm text-slate-500">No history yet.</p> : null}
      </div>
      {pendingDelete ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-4">
          <div className="w-full max-w-sm rounded-[24px] bg-[#1e293b] p-4">
            <p className="text-sm text-white">Delete this card from History?</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setPendingDelete(null)} className="h-12 rounded-2xl border border-white/10 text-sm text-white">Cancel</button>
              <button
                type="button"
                onClick={() => {
                  onDelete(pendingDelete)
                  setPendingDelete(null)
                }}
                className="h-12 rounded-2xl bg-rose-500 text-sm font-semibold text-white"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  )
}

function HistoryRow({
  card,
  verdict,
  net,
  onOpen,
  onAskDelete,
}: {
  card: QueueCard
  verdict: { kind: VerdictKind; label: string } | null
  net: number | null
  onOpen: () => void
  onAskDelete: () => void
}) {
  const startX = useRef<number | null>(null)
  const pressTimer = useRef<number | null>(null)
  return (
    <div
      className="flex items-center gap-3 rounded-2xl bg-[#1e293b] p-2"
      onTouchStart={(event) => {
        startX.current = event.touches[0]?.clientX ?? null
        pressTimer.current = window.setTimeout(onAskDelete, 550)
      }}
      onTouchEnd={(event) => {
        if (pressTimer.current) window.clearTimeout(pressTimer.current)
        const endX = event.changedTouches[0]?.clientX ?? 0
        if (startX.current != null && startX.current - endX > 70) onAskDelete()
        startX.current = null
      }}
      onContextMenu={(event) => {
        event.preventDefault()
        onAskDelete()
      }}
    >
      <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-3 text-left">
        <div className="h-16 w-12 overflow-hidden rounded-lg bg-[#0f172a]">
          {card.images[0] ? <img src={card.images[0]} alt="" className="h-full w-full object-cover" /> : null}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-white">{card.analysis?.identification.playerOrPokemon || card.previewName || 'Card'}</p>
          <p className="text-xs text-slate-400">Net 10 {formatMoney(net)}</p>
        </div>
        {verdict ? <VerdictBadge kind={verdict.kind} label={verdict.label} /> : null}
      </button>
    </div>
  )
}

function FilterChip({ active, label, onClick }: { active: boolean; label: string; onClick: () => void }) {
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
