import { useState } from 'react'
import { ChevronDown, ChevronLeft, X } from 'lucide-react'
import { fullSetName, needsSetCheck, scanHeader } from '../lib/cardLabel'
import { cardsWithoutSales, marketPrice, priceSourceLabel } from '../lib/collection'
import { formatMoney } from '../lib/roi'
import type { QueueCard, SetCandidate } from '../types'
import { SwipeRow } from './SwipeRow'
import { TraitBadges } from './TraitBadges'

export function ReviewScans({
  cards,
  onBack,
  onOpen,
  onRemove,
  onQuantity,
  onCreateLot,
  onAddToCollection,
  onVariant,
  onEditSet,
  onPickSet,
  onConfirmBack,
}: {
  cards: QueueCard[]
  onBack: () => void
  onOpen: (id: string) => void
  onRemove: (id: string) => void
  onQuantity: (id: string, quantity: number) => void
  onCreateLot: () => void
  onAddToCollection: () => void
  onVariant: (id: string) => void
  onEditSet: (id: string) => void
  onPickSet: (id: string, candidate: SetCandidate) => void
  onConfirmBack: (id: string) => void
}) {
  const [openId, setOpenId] = useState<string | null>(null)
  const items = cards.reduce((sum, card) => sum + card.quantity, 0)
  const total = cards.reduce((sum, card) => sum + (marketPrice(card) ?? 0) * card.quantity, 0)
  const withoutSales = cardsWithoutSales(cards)

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-[#0b1220] text-white">
      <header className="flex items-center gap-3 px-4 pb-3 safe-top">
        <button type="button" onClick={onBack} aria-label="Back to scanner" className="flex h-11 w-11 items-center justify-center rounded-full bg-white/5">
          <ChevronLeft size={20} />
        </button>
        <h1 className="flex-1 text-lg font-semibold">Review Scans</h1>
        <button type="button" className="h-10 rounded-full border border-white/10 px-3 text-xs text-slate-200">
          No Binder
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-44">
        {cards.map((card) => {
          const id = card.analysis?.identification ?? card.previewIdentification
          const expanded = openId === card.id
          return (
            <SwipeRow key={card.id} onDelete={() => onRemove(card.id)} className="mb-2 rounded-2xl">
            <article className="rounded-2xl bg-[#1e293b] p-3">
              <div className="flex items-center gap-3">
                <button type="button" onClick={() => onOpen(card.id)} className="relative h-16 w-12 shrink-0 overflow-hidden rounded-lg bg-[#0f172a]">
                  {card.images[0] ? <img src={card.images[0]} alt="" className="h-full w-full object-cover" /> : null}
                  {card.stockImage ? <span className="absolute inset-x-0 bottom-0 bg-black/70 text-center text-[8px] font-semibold text-slate-100">Stock image</span> : null}
                </button>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="truncate font-semibold">{card.status === 'error' ? 'Could not identify' : id?.playerOrPokemon || card.previewName || card.stageLabel || 'Scanning'}</p>
                    <TraitBadges card={id} />
                    {needsSetCheck(card) ? <span className="rounded-full bg-amber-300/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200">Check set</span> : null}
                  </div>
                  <button type="button" onClick={() => onEditSet(card.id)} className="flex max-w-full items-center gap-1 truncate text-left text-xs text-teal-200">
                    <span className="truncate">{card.awaitingBack ? 'Flip it — scan the back' : fullSetName(id) || 'Set'}</span>
                    <span aria-hidden="true" className="shrink-0 text-slate-400">›</span>
                  </button>
                  <p className="truncate text-xs text-slate-300">{scanHeader(id ?? null)}</p>
                  <div className="flex items-center gap-2">
                    <p className="text-sm text-teal-200">{card.status === 'error' ? card.error || 'Retry or search manually' : card.pricePending ? 'Looking up…' : marketPrice(card) == null ? 'No sales found' : `MKT ${formatMoney(marketPrice(card), 2)}`}</p>
                    {!card.pricePending && card.status !== 'error' ? <p className="text-[11px] text-slate-400">{priceSourceLabel(card)}</p> : null}
                    <button type="button" onClick={() => onVariant(card.id)} className="text-[10px] font-semibold text-slate-300">Variant</button>
                  </div>
                </div>
                <button type="button" onClick={() => onRemove(card.id)} aria-label="Remove scan" className="h-9 w-9 rounded-full bg-white/5">
                  <X size={16} className="mx-auto" />
                </button>
              </div>
              <div className="mt-2 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => onQuantity(card.id, Math.max(1, card.quantity - 1))} className="h-9 w-9 rounded-full bg-white/5">−</button>
                  <span className="w-6 text-center text-sm">{card.quantity}</span>
                  <button type="button" onClick={() => onQuantity(card.id, card.quantity + 1)} className="h-9 w-9 rounded-full bg-white/5">+</button>
                </div>
                <button type="button" onClick={() => setOpenId(expanded ? null : card.id)} aria-label="Expand scan" className="h-9 w-9 rounded-full bg-white/5">
                  <ChevronDown size={16} className={`mx-auto ${expanded ? 'rotate-180' : ''}`} />
                </button>
              </div>
              {needsSetCheck(card) && id?.candidateSets?.length ? (
                <div className="mt-2 flex flex-wrap gap-1">
                  {id.candidateSets.slice(0, 3).map((candidate) => (
                    <button key={candidate.label} type="button" onClick={() => onPickSet(card.id, candidate)} className="rounded-full bg-white/10 px-2 py-1 text-[11px] text-white">
                      {candidate.label}
                    </button>
                  ))}
                </div>
              ) : null}
              {needsSetCheck(card) && card.images.length < 2 ? (
                <button type="button" onClick={() => onConfirmBack(card.id)} className="mt-2 h-8 rounded-full border border-white/15 px-3 text-[11px] font-semibold text-slate-200">
                  Scan back to confirm
                </button>
              ) : null}
              {expanded ? (
                <p className="mt-2 text-xs text-slate-300">
                  {card.analysis?.identification.slabbed ? 'Graded slab' : 'Raw card'} · {card.stageLabel || card.status}
                  {card.lotName ? ` · ${card.lotName}` : ''}
                </p>
              ) : null}
            </article>
            </SwipeRow>
          )
        })}
        {!cards.length ? <p className="py-16 text-center text-sm text-slate-400">No scans yet.</p> : null}
      </div>

      <footer className="absolute inset-x-0 bottom-0 border-t border-white/10 bg-[#0f172a] px-4 pt-3 safe-bottom">
        <div className="mb-3 flex justify-between text-sm">
          <span>ITEMS {items}</span>
          <span>MARKET TOTAL {formatMoney(total, 2)}{withoutSales ? ` · ${withoutSales} without sales` : ''}</span>
        </div>
        <div className="mb-3 grid grid-cols-2 gap-2">
          <button type="button" onClick={onCreateLot} disabled={!cards.length} className="h-12 rounded-2xl border border-white/15 text-sm font-semibold disabled:opacity-40">
            Create Lot
          </button>
          <button type="button" onClick={onAddToCollection} disabled={!cards.length} className="h-12 rounded-2xl bg-teal-300 text-sm font-semibold text-slate-950 disabled:opacity-40">
            Add to Collection
          </button>
        </div>
      </footer>
    </div>
  )
}
