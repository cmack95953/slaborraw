import { useEffect, useRef, useState } from 'react'
import { suggestChecklistCard, suggestSets, type ChecklistHit, type SetSuggestion } from '../lib/api'
import type { CardIdentification } from '../types'

export function SetEditSheet({
  open,
  passcode,
  card,
  onClose,
  onConfirm,
  setOnly = false,
}: {
  open: boolean
  passcode: string
  card: CardIdentification | null
  onClose: () => void
  onConfirm: (next: { set: SetSuggestion; cardNumber: string; checklist: ChecklistHit | null }) => void
  setOnly?: boolean
}) {
  const setRef = useRef<HTMLInputElement>(null)
  const [setQuery, setSetQuery] = useState('')
  const [cardNumber, setCardNumber] = useState('')
  const [sets, setSets] = useState<SetSuggestion[]>([])
  const [picked, setPicked] = useState<SetSuggestion | null>(null)
  const [hits, setHits] = useState<ChecklistHit[]>([])
  const [checklist, setChecklist] = useState<ChecklistHit | null>(null)

  useEffect(() => {
    if (!open || !card) return
    const initial = [card.year, card.manufacturer, card.setName].filter(Boolean).join(' ')
    setSetQuery(initial)
    setCardNumber(card.cardNumber || '')
    setPicked(null)
    setChecklist(null)
    window.setTimeout(() => setRef.current?.focus(), 30)
  }, [open, card])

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
        className="w-full rounded-t-[28px] bg-[#0f172a] px-4 pb-6 pt-4 safe-bottom"
        onClick={(event) => event.stopPropagation()}
        onSubmit={(event) => {
          event.preventDefault()
          const set = picked ?? {
            label: setQuery.trim(),
            year: card.year,
            manufacturer: card.manufacturer,
            setName: setQuery.trim() || card.setName,
            sport: card.sportOrCategory,
          }
          if (!set.setName || (!setOnly && !cardNumber.trim())) return
          onConfirm({ set, cardNumber: setOnly ? (card.cardNumber || '') : cardNumber.trim(), checklist: setOnly ? null : checklist })
        }}
      >
        <h2 className="text-base font-semibold text-white">{setOnly ? 'Change set' : 'Fix set and card #'}</h2>
        <label className="mt-3 block text-sm text-slate-300">
          Set
          <input
            ref={setRef}
            value={setQuery}
            onChange={(event) => {
              setSetQuery(event.target.value)
              setPicked(null)
            }}
            className="mt-1 h-12 w-full rounded-2xl border border-white/10 bg-[#1e293b] px-3 text-white"
          />
        </label>
        <div className="mt-2 flex flex-wrap gap-2">
          {sets.map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => {
                setPicked(item)
                setSetQuery(item.label)
              }}
              className={`rounded-full px-3 py-2 text-xs font-semibold ${picked?.label === item.label ? 'bg-teal-300 text-slate-950' : 'bg-white/10 text-white'}`}
            >
              {item.label}
            </button>
          ))}
        </div>
        {setOnly ? null : <label className="mt-3 block text-sm text-slate-300">
          Card #
          <input
            value={cardNumber}
            onChange={(event) => {
              setCardNumber(event.target.value)
              setChecklist(null)
            }}
            className="mt-1 h-12 w-full rounded-2xl border border-white/10 bg-[#1e293b] px-3 text-white"
          />
        </label>}
        {setOnly ? null : <div className="mt-2 flex flex-wrap gap-2">
          {hits.map((hit) => (
            <button
              key={`${hit.cardNumber}-${hit.playerOrPokemon}-${hit.subsetInsert ?? ''}`}
              type="button"
              onClick={() => setChecklist(hit)}
              className={`rounded-full px-3 py-2 text-xs font-semibold ${checklist === hit ? 'bg-teal-300 text-slate-950' : 'bg-white/10 text-white'}`}
            >
              #{hit.cardNumber} {hit.playerOrPokemon}{hit.subsetInsert ? ` · ${hit.subsetInsert}` : ''}
            </button>
          ))}
        </div>}
        <button type="submit" className="mt-4 h-12 w-full rounded-2xl bg-teal-300 text-sm font-semibold text-slate-950">
          Use this set
        </button>
      </form>
    </div>
  )
}
