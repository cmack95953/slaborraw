import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { suggestSets, type SetSuggestion } from '../lib/api'
import { manualLookupError, type ManualLookupFields } from '../lib/manualLookup'

export function ManualSearch({
  open,
  title,
  passcode,
  demoMode,
  initial,
  onClose,
  onSubmit,
}: {
  open: boolean
  title: string
  passcode: string
  demoMode: boolean
  initial?: Partial<ManualLookupFields>
  onClose: () => void
  onSubmit: (fields: ManualLookupFields) => Promise<string | null>
}) {
  const setRef = useRef<HTMLInputElement>(null)
  const playerRef = useRef<HTMLInputElement>(null)
  const numberRef = useRef<HTMLInputElement>(null)
  const [setQuery, setSetQuery] = useState('')
  const [player, setPlayer] = useState('')
  const [cardNumber, setCardNumber] = useState('')
  const [sets, setSets] = useState<SetSuggestion[]>([])
  const [picked, setPicked] = useState<SetSuggestion | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setSetQuery(initial?.setQuery || '')
    setPlayer(initial?.player || '')
    setCardNumber(initial?.cardNumber || '')
    setPicked(initial?.picked ?? null)
    setSets([])
    setBusy(false)
    setError(null)
    window.setTimeout(() => setRef.current?.focus(), 30)
    // Reset only when the sheet opens so typing is not wiped by queue updates.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  useEffect(() => {
    if (!open || demoMode || !passcode || setQuery.trim().length < 2) {
      setSets([])
      return
    }
    const handle = window.setTimeout(() => {
      void suggestSets(passcode, { q: setQuery, player }).then(setSets).catch(() => setSets([]))
    }, 150)
    return () => window.clearTimeout(handle)
  }, [open, demoMode, passcode, setQuery, player])

  if (!open) return null

  async function submit(event?: FormEvent) {
    event?.preventDefault()
    if (busy) return
    const fields = { setQuery, player, cardNumber, picked }
    const invalid = manualLookupError(fields)
    if (invalid) {
      setError(invalid)
      return
    }
    setBusy(true)
    setError(null)
    try {
      const failure = await onSubmit(fields)
      if (failure) setError(failure)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Lookup failed. Try again.')
    } finally {
      setBusy(false)
    }
  }

  function advance(event: KeyboardEvent<HTMLInputElement>, next: HTMLInputElement | null) {
    if (event.key !== 'Enter') return
    event.preventDefault()
    if (next) next.focus()
    else void submit()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/60">
      <form className="w-full rounded-t-[28px] bg-[#0f172a] px-4 pb-6 pt-4 safe-bottom" onSubmit={(event) => void submit(event)}>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-semibold text-white">{title}</h2>
          <button type="button" onClick={onClose} className="text-sm text-slate-300">Close</button>
        </div>
        <label className="block text-sm text-slate-300">
          Set
          <input
            ref={setRef}
            value={setQuery}
            enterKeyHint="next"
            autoCapitalize="words"
            autoCorrect="off"
            disabled={busy}
            onChange={(event) => {
              setSetQuery(event.target.value)
              setPicked(null)
              setError(null)
            }}
            onKeyDown={(event) => advance(event, playerRef.current)}
            placeholder="2024 Topps Chrome"
            className="mt-1 h-12 w-full rounded-2xl border border-white/10 bg-[#1e293b] px-3 text-sm text-white"
          />
        </label>
        <div className="mt-2 flex flex-wrap gap-2">
          {sets.map((item) => (
            <button
              key={item.label}
              type="button"
              disabled={busy}
              onClick={() => {
                setPicked(item)
                setSetQuery(item.label)
                playerRef.current?.focus()
              }}
              className={`rounded-full px-3 py-2 text-xs font-semibold ${picked?.label === item.label ? 'bg-teal-300 text-slate-950' : 'bg-white/10 text-white'}`}
            >
              {item.label}
            </button>
          ))}
        </div>
        <label className="mt-3 block text-sm text-slate-300">
          Player/Pokémon
          <input
            ref={playerRef}
            value={player}
            enterKeyHint="next"
            autoCapitalize="words"
            disabled={busy}
            onChange={(event) => {
              setPlayer(event.target.value)
              setError(null)
            }}
            onKeyDown={(event) => advance(event, numberRef.current)}
            placeholder="Player or Pokémon"
            className="mt-1 h-12 w-full rounded-2xl border border-white/10 bg-[#1e293b] px-3 text-sm text-white"
          />
        </label>
        <label className="mt-3 block text-sm text-slate-300">
          Card #
          <input
            ref={numberRef}
            value={cardNumber}
            enterKeyHint="go"
            autoCapitalize="characters"
            autoCorrect="off"
            disabled={busy}
            onChange={(event) => {
              setCardNumber(event.target.value)
              setError(null)
            }}
            onKeyDown={(event) => advance(event, null)}
            placeholder="Card number"
            className="mt-1 h-12 w-full rounded-2xl border border-white/10 bg-[#1e293b] px-3 text-sm text-white"
          />
        </label>
        {error ? <p className="mt-3 rounded-2xl bg-rose-500/15 px-3 py-2 text-sm text-rose-100">{error}</p> : null}
        <button type="submit" disabled={busy} className="mt-3 h-12 w-full rounded-2xl bg-teal-300 text-sm font-semibold text-slate-950 disabled:opacity-60">
          {busy ? 'Looking up…' : 'Look up card'}
        </button>
      </form>
    </div>
  )
}
