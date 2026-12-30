import { useEffect, useMemo, useRef, useState } from 'react'
import { CardDetail } from './components/CardDetail'
import { PasscodeScreen } from './components/PasscodeScreen'
import { QueueBoard } from './components/QueueBoard'
import { SettingsBar } from './components/SettingsBar'
import { UploadZone, type PendingImage } from './components/UploadZone'
import { ANALYZE_CONCURRENCY } from './config'
import { analyzeCard, isDemoQuery, verifyPasscode } from './lib/api'
import { demoQueue } from './lib/demoData'
import { downloadText, psaExportLines, queueToCsv } from './lib/export'
import { DEFAULT_SETTINGS } from './lib/roi'
import { clearPasscode, loadPasscode, loadQueue, loadSettings, savePasscode, saveQueue, saveSettings } from './lib/storage'
import type { QueueCard, RoiSettings } from './types'

export default function App() {
  const demoQuery = isDemoQuery()
  const [passcode, setPasscode] = useState<string | null>(() => loadPasscode())
  const [unlocked, setUnlocked] = useState(() => Boolean(loadPasscode()))
  const [demoMode, setDemoMode] = useState(false)
  const [authBusy, setAuthBusy] = useState(false)
  const [authError, setAuthError] = useState<string | null>(null)
  const [settings, setSettings] = useState<RoiSettings>(() => loadSettings())
  const [queue, setQueue] = useState<QueueCard[]>(() => {
    const stored = loadQueue()
    if (stored.length) return stored
    return []
  })
  const [pending, setPending] = useState<PendingImage[]>([])
  const [pairFrontBack, setPairFrontBack] = useState(false)
  const [textOnly, setTextOnly] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const processing = useRef(false)
  const queueRef = useRef(queue)

  const selected = queue.find((card) => card.id === selectedId) ?? null
  const analyzing = queue.some((card) => card.status === 'queued' || card.status === 'analyzing')

  useEffect(() => {
    saveSettings(settings)
  }, [settings])

  useEffect(() => {
    queueRef.current = queue
    saveQueue(queue)
  }, [queue])

  useEffect(() => {
    if (!unlocked || demoMode || !passcode) return
    void verifyPasscode(passcode).then((result) => {
      if (result === 'unauthorized') {
        clearPasscode()
        setPasscode(null)
        setUnlocked(false)
        setAuthError('Saved passcode was rejected.')
      }
      if (result === 'unreachable') {
        setDemoMode(true)
        setQueue((current) => (current.length ? current : demoQueue()))
      }
    })
  }, [unlocked, demoMode, passcode])

  useEffect(() => {
    if (!unlocked || demoMode || processing.current) return
    const next = queue.find((card) => card.status === 'queued')
    if (!next || !passcode) return
    processing.current = true
    void runQueue(passcode)
  }, [queue, unlocked, demoMode, passcode])

  async function runQueue(code: string) {
    try {
      while (true) {
        const batch = takeQueued(ANALYZE_CONCURRENCY)
        if (!batch.length) break
        await Promise.all(batch.map((card) => analyzeOne(code, card)))
      }
    } finally {
      processing.current = false
    }
  }

  function takeQueued(limit: number): QueueCard[] {
    const picked: QueueCard[] = []
    const next = queueRef.current.map((card) => {
      if (card.status === 'queued' && picked.length < limit) {
        const analyzingCard = { ...card, status: 'analyzing' as const }
        picked.push(analyzingCard)
        return analyzingCard
      }
      return card
    })
    queueRef.current = next
    setQueue(next)
    return picked
  }

  async function analyzeOne(code: string, card: QueueCard) {
    try {
      const analysis = await analyzeCard(code, {
        images: card.images,
        textOverride: card.textOverride || undefined,
        textOnly: card.textOnly || undefined,
      })
      setQueue((current) => {
        const next = current.map((item) =>
          item.id === card.id ? { ...item, status: 'done' as const, analysis, error: null } : item,
        )
        queueRef.current = next
        return next
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Analysis failed'
      if (message === 'Passcode rejected') {
        clearPasscode()
        setUnlocked(false)
        setPasscode(null)
      }
      setQueue((current) => {
        const next = current.map((item) =>
          item.id === card.id ? { ...item, status: 'error' as const, error: message } : item,
        )
        queueRef.current = next
        return next
      })
    }
  }

  async function handleUnlock(value: string) {
    setAuthBusy(true)
    setAuthError(null)
    const result = await verifyPasscode(value)
    setAuthBusy(false)
    if (result === 'unauthorized') {
      setAuthError('Wrong passcode.')
      return
    }
    savePasscode(value)
    setPasscode(value)
    setUnlocked(true)
    if (result === 'unreachable') {
      setDemoMode(true)
      setQueue((current) => (current.length ? current : demoQueue()))
    }
  }

  function enterDemo() {
    setDemoMode(true)
    setUnlocked(true)
    setQueue((current) => (current.some((card) => card.example) ? current : [...demoQueue(), ...current]))
  }

  function queueCards() {
    const cards: QueueCard[] = []
    if (pending.length) {
      if (pairFrontBack) {
        for (let i = 0; i < pending.length; i += 2) {
          const images = pending.slice(i, i + 2).map((image) => image.dataUrl)
          cards.push(newCard({ images, textOverride: textOnly, textOnly: '' }))
        }
      } else {
        for (const image of pending) {
          cards.push(newCard({ images: [image.dataUrl], textOverride: textOnly, textOnly: '' }))
        }
      }
    } else if (textOnly.trim()) {
      cards.push(newCard({ images: [], textOverride: '', textOnly: textOnly.trim() }))
    }

    if (demoMode) {
      setToast('Demo mode cannot call live search. Deploy the Worker and unlock with the passcode for real cards.')
      setQueue((current) => [
        ...cards.map((card) => ({
          ...card,
          status: 'error' as const,
          error: 'Live analysis is unavailable in demo mode.',
        })),
        ...current,
      ])
    } else {
      setQueue((current) => [...cards, ...current])
    }
    setPending([])
    setTextOnly('')
  }

  async function copySummary() {
    const lines = psaExportLines(queue)
    await navigator.clipboard.writeText(lines.join('\n'))
    setToast(`Copied ${lines.length} PSA item ${lines.length === 1 ? 'entry' : 'entries'}.`)
  }

  function exportCsv() {
    downloadText('slaborraw-queue.csv', queueToCsv(queue, settings), 'text/csv')
  }

  const banner = useMemo(() => {
    if (!demoMode) return null
    return 'EXAMPLE DATA — live Worker is unreachable or demo mode is on. These sample cards are not current market comps.'
  }, [demoMode])

  if (!unlocked) {
    return (
      <PasscodeScreen
        busy={authBusy}
        error={authError}
        demoHint={demoQuery}
        onSubmit={(value) => void handleUnlock(value)}
        onDemo={enterDemo}
      />
    )
  }

  return (
    <div className="mx-auto min-h-dvh max-w-6xl px-4 py-5 sm:px-6 sm:py-8">
      <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-emerald-400">PSA grading ROI</p>
          <h1 className="font-display text-4xl text-white sm:text-5xl">SlabOrRaw</h1>
          <p className="mt-2 max-w-xl text-sm text-slate-400">
            Identify the card, pull live Raw / PSA 9 / PSA 10 comps, and decide whether to submit or sell raw.
            Recommendations use market data, fees, and ROI math only — never a guessed grade.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void copySummary()}
            className="rounded-xl bg-white px-3 py-2 text-sm font-semibold text-slate-950"
          >
            Summary Export
          </button>
          <button
            type="button"
            onClick={exportCsv}
            className="rounded-xl border border-slate-600 px-3 py-2 text-sm font-semibold text-white"
          >
            CSV
          </button>
        </div>
      </header>

      {banner ? (
        <div className="mb-4 rounded-2xl bg-amber-500/15 px-4 py-3 text-sm text-amber-100 ring-1 ring-amber-400/30">
          {banner}
        </div>
      ) : null}

      <SettingsBar settings={settings} onChange={setSettings} />

      <div className="mt-4">
        <UploadZone
          pairFrontBack={pairFrontBack}
          onPairFrontBack={setPairFrontBack}
          pending={pending}
          onPending={setPending}
          textOnly={textOnly}
          onTextOnly={setTextOnly}
          onQueue={queueCards}
          busy={analyzing}
        />
      </div>

      <div className="mt-5 mb-3 flex items-center justify-between">
        <h2 className="text-lg font-semibold text-white">Batch queue</h2>
        <button
          type="button"
          onClick={() => setQueue([])}
          className="text-xs font-medium text-slate-400 hover:text-white"
        >
          Clear queue
        </button>
      </div>
      <QueueBoard queue={queue} settings={settings} onSelect={setSelectedId} />

      <p className="mt-6 text-center text-xs text-slate-500">
        Personal side project. Not affiliated with PSA, Topps, Panini, or The Pokémon Company. Default fees:{' '}
        ${DEFAULT_SETTINGS.gradingFee} grading + ${DEFAULT_SETTINGS.shippingBuffer} shipping.
      </p>

      {selected ? (
        <CardDetail
          card={selected}
          settings={settings}
          onClose={() => setSelectedId(null)}
          onOverride={(value) =>
            setQueue((current) => current.map((card) => (card.id === selected.id ? { ...card, textOverride: value } : card)))
          }
          onReanalyze={() =>
            setQueue((current) =>
              current.map((card) =>
                card.id === selected.id ? { ...card, status: 'queued', error: null, example: false } : card,
              ),
            )
          }
        />
      ) : null}

      {toast ? (
        <div className="fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-full bg-slate-100 px-4 py-2 text-sm font-medium text-slate-900 shadow-lg">
          {toast}
          <button type="button" className="ml-3 text-slate-500" onClick={() => setToast(null)}>
            OK
          </button>
        </div>
      ) : null}
    </div>
  )
}

function newCard(input: { images: string[]; textOverride: string; textOnly: string }): QueueCard {
  return {
    id: crypto.randomUUID(),
    status: 'queued',
    error: null,
    images: input.images,
    textOverride: input.textOverride,
    textOnly: input.textOnly,
    analysis: null,
    example: false,
    createdAt: Date.now(),
  }
}
