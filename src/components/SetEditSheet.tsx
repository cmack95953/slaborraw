import { useEffect, useRef, useState } from 'react'
import { searchHedgeCards, suggestChecklistCard, suggestSets, type ChecklistHit, type SetSuggestion } from '../lib/api'
import { fullSetName, parseSetInput } from '../lib/cardLabel'
import type { CardIdentification, SetCandidate } from '../types'

export function SetEditSheet({
  open,
  passcode,
  card,
  onClose,
  onConfirm,
  onPickCandidate,
  setOnly = false,
}: {
  open: boolean
  passcode: string
  card: CardIdentification | null
  onClose: () => void
  onConfirm: (next: { set: SetSuggestion; cardNumber: string; checklist: ChecklistHit | null }) => void
  onPickCandidate?: (candidate: SetCandidate) => void
  setOnly?: boolean
}) {
  const queryRef = useRef<HTMLInputElement>(null)
  const [catalogQuery, setCatalogQuery] = useState('')
  const [catalogHits, setCatalogHits] = useState<SetCandidate[]>([])
  const [catalogLoading, setCatalogLoading] = useState(false)
  const [setQuery, setSetQuery] = useState('')
  const [cardNumber, setCardNumber] = useState('')
  const [sets, setSets] = useState<SetSuggestion[]>([])
  const [picked, setPicked] = useState<SetSuggestion | null>(null)
  const [hits, setHits] = useState<ChecklistHit[]>([])
  const [checklist, setChecklist] = useState<ChecklistHit | null>(null)

  useEffect(() => {
    if (!open || !card) return
    const seed = [card.year, card.setName, card.playerOrPokemon, card.cardNumber].filter(Boolean).join(' ').trim()
    setCatalogQuery(seed)
    setCatalogHits([])
    setSetQuery(fullSetName(card))
    setCardNumber(card.cardNumber || '')
    setPicked(null)
    setChecklist(null)
    window.setTimeout(() => queryRef.current?.focus(), 30)
  }, [open, card])

  useEffect(() => {
    if (!open || !card || catalogQuery.trim().length < 2 || !passcode) {
      setCatalogHits([])
      return
    }
    let cancelled = false
    setCatalogLoading(true)
    const handle = window.setTimeout(() => {
      void searchHedgeCards(passcode, catalogQuery, card.sportOrCategory)
        .then((res) => { if (!cancelled) setCatalogHits(res) })
        .catch(() => { if (!cancelled) setCatalogHits([]) })
        .finally(() => { if (!cancelled) setCatalogLoading(false) })
    }, 180)
    return () => {
      cancelled = true
      window.clearTimeout(handle)
    }
  }, [open, card, passcode, catalogQuery])

  useEffect(() => {
    if (!open || !card || setQuery.trim().length < 2) {
      setSets([])
      return
    }
    const handle = window.setTimeout(() => {
      void suggestSets(passcode, {
        q: setQuery,
        sport: card.sportOrCategory,
        player: card.playerOrPokemon,
        year: card.year,
      }).then(setSets).catch(() => setSets([]))
    }, 150)
    return () => window.clearTimeout(handle)
  }, [open, card, passcode, setQuery])

  useEffect(() => {
    if (!open || !card || !picked || cardNumber.trim().length < 1) {
      setHits([])
      return
    }
    const handle = window.setTimeout(() => {
      void suggestChecklistCard(passcode, {
        set: picked.label,
        number: cardNumber,
        sport: card.sportOrCategory,
        player: card.playerOrPokemon,
      }).then(setHits).catch(() => setHits([]))
    }, 150)
    return () => window.clearTimeout(handle)
  }, [open, card, passcode, picked, cardNumber])

  if (!open || !card) return null

  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/60" onClick={onClose}>
      <form
        className="flex max-h-[85dvh] w-full flex-col overflow-hidden rounded-t-[28px] bg-[#0f172a] px-4 pb-6 pt-4 safe-bottom"
        onClick={(event) => event.stopPropagation()}
        onSubmit={(event) => {
          event.preventDefault()
          const set = picked ?? parseSetInput(setQuery, card)
          if (!set.setName || (!setOnly && !cardNumber.trim())) return
          onConfirm({
            set,
            cardNumber: setOnly ? (card.cardNumber || '') : cardNumber.trim(),
            checklist: setOnly ? null : checklist,
          })
        }}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-white">Change card, set, # or parallel</h2>
          <button type="button" onClick={onClose} className="text-xs font-semibold text-slate-400">Close</button>
        </div>

        <label className="mt-3 block text-xs font-medium text-slate-300">
          Quick search (Card Hedge catalog)
          <input
            ref={queryRef}
            value={catalogQuery}
            onChange={(event) => setCatalogQuery(event.target.value)}
            placeholder="e.g. 2024 Prizm Drake Maye Silver 12"
            className="mt-1 h-11 w-full rounded-2xl border border-white/15 bg-[#1e293b] px-3 text-sm text-white"
          />
        </label>

        <div className="mt-2 min-h-0 flex-1 space-y-1.5 overflow-y-auto overscroll-contain">
          {catalogLoading ? <p className="text-xs text-slate-400">Searching catalog…</p> : null}
          {catalogHits.slice(0, 12).map((cand) => (
            <button
              key={cand.cardId || cand.label}
              type="button"
              onClick={() => {
                if (onPickCandidate) onPickCandidate(cand)
                else {
                  onConfirm({
                    set: { year: cand.year, manufacturer: cand.manufacturer, setName: cand.setName, sport: cand.sportOrCategory || card.sportOrCategory, label: cand.setName },
                    cardNumber: cand.cardNumber,
                    checklist: null,
                  })
                }
              }}
              className="flex w-full items-center gap-2.5 rounded-2xl bg-white/5 p-2 text-left active:bg-white/15"
            >
              <div className="h-12 w-9 shrink-0 overflow-hidden rounded-lg bg-[#1e293b]">
                {cand.imageUrl ? <img src={cand.imageUrl} alt="" className="h-full w-full object-cover" /> : null}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-white">{cand.player || cand.description || cand.label}</p>
                <p className="truncate text-[11px] text-slate-300">{cand.setName}{cand.cardNumber ? ` · #${cand.cardNumber}` : ''}</p>
                {cand.officialParallel ? (
                  <span className="mt-0.5 inline-block rounded-full bg-teal-300/20 px-2 py-0.5 text-[10px] font-semibold text-teal-200">{cand.officialParallel}</span>
                ) : (
                  <span className="mt-0.5 inline-block rounded-full bg-white/10 px-2 py-0.5 text-[10px] text-slate-300">Base</span>
                )}
              </div>
            </button>
          ))}

          <details className="pt-2">
            <summary className="cursor-pointer text-xs font-semibold text-slate-400">Manual set & card # override</summary>
            <label className="mt-2 block text-xs text-slate-300">
              Set
              <input
                value={setQuery}
                onChange={(event) => {
                  setSetQuery(event.target.value)
                  setPicked(null)
                }}
                className="mt-1 h-10 w-full rounded-xl border border-white/10 bg-[#1e293b] px-3 text-sm text-white"
              />
            </label>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {sets.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => {
                    setPicked(item)
                    setSetQuery(item.label)
                  }}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${picked?.label === item.label ? 'bg-teal-300 text-slate-950' : 'bg-white/10 text-white'}`}
                >
                  {item.label}
                </button>
              ))}
            </div>
            {setOnly ? null : (
              <label className="mt-2 block text-xs text-slate-300">
                Card #
                <input
                  value={cardNumber}
                  onChange={(event) => {
                    setCardNumber(event.target.value)
                    setChecklist(null)
                  }}
                  className="mt-1 h-10 w-full rounded-xl border border-white/10 bg-[#1e293b] px-3 text-sm text-white"
                />
              </label>
            )}
            {setOnly ? null : (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {hits.map((hit) => (
                  <button
                    key={`${hit.cardNumber}-${hit.playerOrPokemon}-${hit.subsetInsert ?? ''}`}
                    type="button"
                    onClick={() => setChecklist(hit)}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${checklist === hit ? 'bg-teal-300 text-slate-950' : 'bg-white/10 text-white'}`}
                  >
                    #{hit.cardNumber} {hit.playerOrPokemon}{hit.subsetInsert ? ` · ${hit.subsetInsert}` : ''}
                  </button>
                ))}
              </div>
            )}
            <button type="submit" className="mt-3 h-10 w-full rounded-xl bg-teal-300 text-xs font-semibold text-slate-950">
              Use manual set & #
            </button>
          </details>
        </div>
      </form>
    </div>
  )
}
