import { useEffect, useState } from 'react'
import { ScanLine, Search } from 'lucide-react'
import { lookupCert, searchCards, suggestSets, type CertLookup, type SearchCard, type SetSuggestion } from '../lib/api'
import { detectGraderLabel } from '../lib/certDetect'

const GRADERS = ['PSA', 'CGC', 'BGS', 'SGC', 'TAG'] as const

export function HomeScreen({
  passcode,
  demoMode,
  onScan,
  onOpenCard,
  onOpenCert,
}: {
  passcode: string
  demoMode: boolean
  onScan: () => void
  onOpenCard: (card: SearchCard) => void
  onOpenCert: (cert: CertLookup) => void
}) {
  const [mode, setMode] = useState<'card' | 'cert'>('card')
  const [query, setQuery] = useState('')
  const [cert, setCert] = useState('')
  const [grader, setGrader] = useState<(typeof GRADERS)[number] | ''>('')
  const [sets, setSets] = useState<SetSuggestion[]>([])
  const [results, setResults] = useState<SearchCard[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [certMissing, setCertMissing] = useState(false)

  useEffect(() => {
    if (mode !== 'card' || demoMode || !passcode || query.trim().length < 2) {
      setSets([])
      return
    }
    const handle = window.setTimeout(() => {
      void suggestSets(passcode, { q: query }).then(setSets).catch(() => setSets([]))
    }, 150)
    return () => window.clearTimeout(handle)
  }, [mode, demoMode, passcode, query])

  useEffect(() => {
    if (mode !== 'card' || demoMode || !passcode || query.trim().length < 3) return
    const handle = window.setTimeout(() => {
      void searchCards(passcode, query.trim()).then(setResults).catch(() => undefined)
    }, 350)
    return () => window.clearTimeout(handle)
  }, [mode, demoMode, passcode, query])

  async function runSearch() {
    const q = query.trim()
    if (q.length < 2) return
    setBusy(true)
    setError(null)
    try {
      if (demoMode || !passcode) {
        setResults([])
        setError('Unlock the desk to search live cards.')
        return
      }
      setResults(await searchCards(passcode, q))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Search failed.')
    } finally {
      setBusy(false)
    }
  }

  async function runCert() {
    const value = cert.trim()
    setCertMissing(false)
    if (!value) {
      setError('Enter a cert number.')
      return
    }
    const picked = grader || detectGraderLabel(value)
    if (!picked) {
      setError('Pick the grader for this cert.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      if (demoMode || !passcode) {
        setError('Unlock the desk to look up a cert.')
        return
      }
      const found = await lookupCert(passcode, value, picked)
      if (!found.found) {
        setCertMissing(true)
        setError('Cert not found')
        return
      }
      onOpenCert(found)
    } catch {
      setCertMissing(true)
      setError('Cert not found')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="px-4 pb-28 pt-6 safe-top">
      <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-emerald-400">SlabOrRaw</p>
      <h1 className="mt-1 text-3xl font-semibold tracking-tight text-white">SlabOrRaw</h1>
      <p className="mt-2 text-sm text-slate-400">Search a card, look up a cert, or scan a stack.</p>

      <div className="mt-5 flex items-center gap-2">
        <button type="button" onClick={() => { setMode('card'); setError(null); setCertMissing(false) }} className={`h-9 rounded-full px-3 text-xs font-semibold ${mode === 'card' ? 'bg-teal-300 text-slate-950' : 'bg-white/10 text-white'}`}>Card</button>
        <button type="button" onClick={() => { setMode('cert'); setError(null); setCertMissing(false) }} className={`h-9 rounded-full px-3 text-xs font-semibold ${mode === 'cert' ? 'bg-teal-300 text-slate-950' : 'bg-white/10 text-white'}`}>Cert #</button>
      </div>

      {mode === 'card' ? (
        <form className="mt-3" onSubmit={(event) => { event.preventDefault(); void runSearch() }}>
          <label className="flex h-14 items-center gap-2 rounded-2xl border border-white/10 bg-[#1e293b] px-3">
            <Search size={18} className="text-slate-400" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search any card…"
              enterKeyHint="search"
              className="h-full w-full bg-transparent text-base text-white outline-none"
            />
          </label>
          {sets.length ? (
            <div className="mt-2 flex flex-wrap gap-2">
              {sets.slice(0, 6).map((item) => (
                <button key={item.label} type="button" onClick={() => { setQuery(item.label); void searchCards(passcode, item.label).then(setResults).catch(() => undefined) }} className="rounded-full bg-white/10 px-3 py-2 text-xs text-white">
                  {item.label}
                </button>
              ))}
            </div>
          ) : null}
          <button type="submit" disabled={busy} className="mt-3 h-12 w-full rounded-2xl bg-white text-sm font-semibold text-slate-950 disabled:opacity-60">
            {busy ? 'Searching…' : 'Search'}
          </button>
        </form>
      ) : (
        <form className="mt-3" onSubmit={(event) => { event.preventDefault(); void runCert() }}>
          <input
            value={cert}
            onChange={(event) => {
              setCert(event.target.value)
              setCertMissing(false)
              const detected = detectGraderLabel(event.target.value)
              if (detected) setGrader(detected)
            }}
            placeholder="Cert number"
            inputMode="text"
            className="h-14 w-full rounded-2xl border border-white/10 bg-[#1e293b] px-3 text-base text-white"
          />
          <div className="mt-2 flex flex-wrap gap-2">
            {GRADERS.map((item) => (
              <button key={item} type="button" onClick={() => setGrader(item)} className={`rounded-full px-3 py-2 text-xs font-semibold ${grader === item ? 'bg-teal-300 text-slate-950' : 'bg-white/10 text-white'}`}>
                {item === 'BGS' ? 'BGS/Beckett' : item}
              </button>
            ))}
          </div>
          <button type="submit" disabled={busy} className="mt-3 h-12 w-full rounded-2xl bg-white text-sm font-semibold text-slate-950 disabled:opacity-60">
            {busy ? 'Looking up…' : 'Look up cert'}
          </button>
        </form>
      )}

      <button type="button" onClick={onScan} className="mt-4 flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-teal-300 text-base font-semibold text-slate-950">
        <ScanLine size={18} />
        Scan cards
      </button>

      {certMissing ? (
        <div className="mt-4 rounded-2xl border border-rose-400/20 bg-rose-500/10 px-4 py-5 text-center">
          <p className="text-base font-semibold text-rose-100">Cert not found</p>
          <p className="mt-1 text-sm text-rose-100/80">Check the number and grader, then try again.</p>
        </div>
      ) : error ? <p className="mt-4 rounded-2xl bg-rose-500/15 px-3 py-2 text-sm text-rose-100">{error}</p> : null}

      <div className="mt-4 space-y-2">
        {results.map((card) => (
          <button key={card.id} type="button" onClick={() => onOpenCard(card)} className="flex w-full gap-3 rounded-2xl bg-[#1e293b] p-2 text-left">
            <div className="h-16 w-12 shrink-0 overflow-hidden rounded-lg bg-[#0f172a]">
              {card.imageUrl ? <img src={card.imageUrl} alt="" className="h-full w-full object-cover" /> : null}
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-white">{card.player || card.title}</p>
              <p className="truncate text-xs text-slate-400">{[card.year, card.setName, card.cardNumber ? `#${card.cardNumber}` : ''].filter(Boolean).join(' ') || card.title}</p>
              <p className="text-xs text-slate-500">{card.price != null ? `$${card.price.toFixed(2)}` : 'Open for prices'}</p>
            </div>
          </button>
        ))}
      </div>
    </div>
  )
}
