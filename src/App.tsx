import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Camera, Download, LayoutGrid, Library, Rows3, ScanLine, Settings2 } from 'lucide-react'
import { CardTile } from './components/CardTile'
import { CollectionPanel } from './components/CollectionPanel'
import { cardCollectionKey, holdingFromIdentification, withCollectionDefaults } from './lib/collection'
import { PasscodeScreen } from './components/PasscodeScreen'
import { ANALYZE_CONCURRENCY, API_URL } from './config'
import { analyzeCard, isDemoQuery, verifyPasscode } from './lib/api'
import { blobToDataUrl, compressImage, hashBlob, makeThumb } from './lib/compress'
import { loadHistory, putHistory, putHistoryMany, type HistoryRecord } from './lib/historyDb'
import { deleteRemoteHistory, mergeHistory, pullHistory, pullThumb, pushHistory } from './lib/sync'
import { ensureSyncKey, saveSyncKey } from './lib/syncKey'
import type { SaleGrade } from './lib/searchLinks'
import { loadCards, loadImage, saveCards, saveImage, type StoredCard } from './lib/db'
import { demoQueue } from './lib/demoData'
import { downloadText, psaExportLines, queueToCsv } from './lib/export'
import { computeRoi, formatMoney } from './lib/roi'
import { computeVerdict } from './lib/verdict'
import { clearPasscode, loadPasscode, loadSettings, savePasscode, saveSettings } from './lib/storage'
import type { QueueCard, RoiSettings } from './types'

const DetailSheet = lazy(() => import('./components/DetailSheet').then((mod) => ({ default: mod.DetailSheet })))
const SettingsSheet = lazy(() => import('./components/SettingsSheet').then((mod) => ({ default: mod.SettingsSheet })))
const PriceSheet = lazy(() => import('./components/PriceSheet').then((mod) => ({ default: mod.PriceSheet })))

export default function App() {
  const demoQuery = isDemoQuery()
  const [passcode, setPasscode] = useState<string | null>(() => loadPasscode())
  const [unlocked, setUnlocked] = useState(() => Boolean(loadPasscode()))
  const [demoMode, setDemoMode] = useState(false)
  const [authBusy, setAuthBusy] = useState(false)
  const [authError, setAuthError] = useState<string | null>(null)
  const [settings, setSettings] = useState<RoiSettings>(() => loadSettings())
  const [queue, setQueue] = useState<QueueCard[]>([])
  const [history, setHistory] = useState<QueueCard[]>([])
  const [tab, setTab] = useState<'snap' | 'queue' | 'collection'>('snap')
  const [syncKey, setSyncKey] = useState(() => ensureSyncKey())
  const [priceTarget, setPriceTarget] = useState<{ cardId: string; grade: SaleGrade } | null>(null)
  const [ready, setReady] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [tableView, setTableView] = useState(false)
  const [frontBack, setFrontBack] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [addBackId, setAddBackId] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const backRef = useRef<HTMLInputElement>(null)
  const queueRef = useRef<QueueCard[]>([])
  const running = useRef(0)
  const objectUrls = useRef<string[]>([])

  const selected = queue.find((card) => card.id === selectedId) ?? history.find((card) => card.id === selectedId) ?? null
  const priceCard = [...queue, ...history].find((card) => card.id === priceTarget?.cardId) ?? null
  const priceIdentity = priceCard?.analysis?.identification ?? priceCard?.previewIdentification ?? null

  useEffect(() => {
    saveSettings(settings)
  }, [settings])

  useEffect(() => {
    let cancelled = false
    void restoreQueue().then((cards) => {
      if (cancelled) return
      if (cards.length) setQueue(cards)
      else if (demoQuery) {
        setDemoMode(true)
        const demo = demoQueue()
        setQueue(demo)
        setHistory(demo.filter((card) => card.analysis).map(withCollectionDefaults))
      }
      void bootHistory(cards)
      setReady(true)
    })
    return () => {
      cancelled = true
    }
  }, [demoQuery])

  useEffect(() => {
    queueRef.current = queue
    if (!ready || demoMode) return
    void persist(queue)
  }, [queue, ready, demoMode])

  useEffect(() => {
    if (!ready || !unlocked || demoMode || !passcode) return
    void bootHistory(queueRef.current)
  }, [ready, unlocked, demoMode, passcode, syncKey])

  useEffect(() => {
    if (!unlocked || demoMode || !passcode) return
    void verifyPasscode(passcode).then((result) => {
      if (result === 'unauthorized') {
        clearPasscode()
        setPasscode(null)
        setUnlocked(false)
        setAuthError('Saved passcode was rejected.')
      }
    })
  }, [unlocked, demoMode, passcode])

  useEffect(() => {
    if (!ready || !unlocked || demoMode || !passcode) return
    pump(passcode)
  }, [queue, ready, unlocked, demoMode, passcode])

  function pump(code: string) {
    const slots = ANALYZE_CONCURRENCY - running.current
    if (slots <= 0) return
    const next = queueRef.current.filter((card) => card.status === 'queued' && !card.example && !card.awaitingBack).slice(0, slots)
    for (const card of next) {
      running.current += 1
      patch(card.id, { status: 'analyzing', stage: 'identifying', stageLabel: 'Identifying' })
      void analyzeOne(code, card).finally(() => {
        running.current -= 1
        pump(code)
      })
    }
  }

  async function analyzeOne(code: string, card: QueueCard) {
    try {
      const images = await Promise.all(
        card.images.map(async (src) => (src.startsWith('data:') ? src : blobToDataUrl(await (await fetch(src)).blob()))),
      )
      const cacheKey = images[0] ? await hashBlob(await (await fetch(images[0])).blob()) : card.textOnly
      const analysis = await analyzeCard(
        code,
        {
          images,
          textOverride: card.textOverride || undefined,
          textOnly: card.textOnly || undefined,
          cacheKey,
        },
        {
          onStage: (stage, label) => patch(card.id, { stage, stageLabel: label }),
          onIdentified: (name, identification) => patch(card.id, { previewName: name, previewIdentification: identification }),
          onPartial: (comps) =>
            setQueue((current) =>
              current.map((item) =>
                item.id === card.id ? { ...item, previewComps: { ...item.previewComps, ...comps } } : item,
              ),
            ),
        },
      )
      const finished = { ...card, status: 'done' as const, analysis, error: null, stage: null, stageLabel: null, previewName: analysis.identification.playerOrPokemon }
      patch(card.id, finished)
      void rememberHistory(finished)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Analysis failed'
      if (message === 'Passcode rejected') {
        clearPasscode()
        setUnlocked(false)
        setPasscode(null)
      }
      patch(card.id, { status: 'error', error: message, stageLabel: 'Error' })
    }
  }

  function patch(id: string, update: Partial<QueueCard>) {
    setQueue((current) => current.map((card) => (card.id === id ? { ...card, ...update } : card)))
  }

  async function handleFiles(files: FileList | null, asBack = false) {
    if (!files?.length) return
    for (const file of [...files]) {
      const blob = await compressImage(file)
      const url = URL.createObjectURL(blob)
      objectUrls.current.push(url)
      const imageId = crypto.randomUUID()
      if (!demoMode) await saveImage(imageId, blob)

      if (asBack && addBackId) {
        patch(addBackId, { images: [...(queueRef.current.find((card) => card.id === addBackId)?.images ?? []), url], awaitingBack: false, status: 'queued' })
        setAddBackId(null)
        flash('Back added')
        continue
      }

      const waiting = frontBack ? queueRef.current.find((card) => card.awaitingBack) : null
      if (waiting) {
        patch(waiting.id, { images: [...waiting.images, url], awaitingBack: false, status: demoMode ? 'done' : 'queued' })
        flash('Back captured')
        continue
      }

      const card = newCard(url, frontBack)
      setQueue((current) => [card, ...current])
      setAddBackId(card.id)
      flash(frontBack ? 'Front captured — snap the back' : 'Front captured')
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
    if (result === 'unreachable' && !queueRef.current.length) {
      setDemoMode(true)
      setQueue(demoQueue())
    }
  }

  function enterDemo() {
    setDemoMode(true)
    setUnlocked(true)
    const demo = demoQueue()
    setQueue(demo)
    setHistory(demo.filter((card) => card.analysis).map(withCollectionDefaults))
  }

  async function bootHistory(queueCards: QueueCard[]) {
    const local = await loadHistory().catch(() => [])
    const migrated = queueCards
      .filter((card) => card.analysis || card.previewName)
      .map((card) => ({ id: card.id, updatedAt: card.createdAt, deleted: false, card }))
    const mergedLocal = mergeHistory(local, migrated)
    await putHistoryMany(mergedLocal).catch(() => undefined)
    setHistory(mergedLocal.filter((record) => !record.deleted).map((record) => withCollectionDefaults(record.card)))

    if (!passcode || demoMode) return
    try {
      const remote = await pullHistory(passcode, syncKey)
      const merged = mergeHistory(mergedLocal, remote)
      for (const record of merged) {
        if (!record.deleted && !record.card.images.length) {
          const thumb = await pullThumb(passcode, syncKey, record.id)
          if (thumb) record.card = { ...record.card, images: [thumb] }
        }
      }
      await putHistoryMany(merged)
      setHistory(merged.filter((record) => !record.deleted).map((record) => withCollectionDefaults(record.card)))
      const remoteById = new Map(remote.map((record) => [record.id, record]))
      for (const record of mergedLocal) {
        if (record.card.example || record.deleted) continue
        const remoteRecord = remoteById.get(record.id)
        if (!remoteRecord || record.updatedAt > remoteRecord.updatedAt) void uploadHistory(record)
      }
    } catch {
      // Offline or Worker sync is down; IndexedDB history still works.
    }
  }

  async function rememberHistory(card: QueueCard) {
    const prepared = withCollectionDefaults({
      ...card,
      ...holdingFromIdentification(card),
      heldPrice: null,
      priceUpdatedAt: Date.now(),
      collectionKey: cardCollectionKey(card),
    })
    const existing = history.find((item) => item.collectionKey && item.collectionKey === prepared.collectionKey)
    const next = existing
      ? { ...existing, quantity: existing.quantity + 1, priceUpdatedAt: Date.now() }
      : prepared
    const record: HistoryRecord = { id: next.id, updatedAt: Date.now(), deleted: false, card: next }
    setHistory((current) => [next, ...current.filter((item) => item.id !== next.id)])
    await putHistory(record).catch(() => undefined)
    void uploadHistory(record)
    if (next.holdingKind !== 'raw' && passcode) void refreshHeldPrice(next.id)
  }

  async function refreshHeldPrice(id: string) {
    if (!passcode) return
    try {
      await fetch(`${API_URL}/history/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-App-Passcode': passcode, 'X-Sync-Key': syncKey },
        body: JSON.stringify({ id }),
      })
      const remote = await pullHistory(passcode, syncKey)
      const match = remote.find((record) => record.id === id)
      if (match) {
        const card = withCollectionDefaults(match.card)
        setHistory((current) => current.map((item) => (item.id === id ? { ...item, ...card, images: item.images } : item)))
      }
    } catch {
      // Price refresh is best-effort; the daily cron will retry.
    }
  }

  async function uploadHistory(record: HistoryRecord) {
    if (!passcode || record.card.example) return
    try {
      let thumbBase64: string | undefined
      const src = record.card.images[0]
      if (src) {
        const blob = await (await fetch(src)).blob()
        const thumb = await makeThumb(blob)
        thumbBase64 = (await blobToDataUrl(thumb)).split(',')[1]
      }
      await pushHistory(passcode, syncKey, { ...record, card: { ...record.card, images: [] } }, thumbBase64)
    } catch {
      // Keep the local History copy if upload fails.
    }
  }

  async function removeHistory(id: string) {
    const record: HistoryRecord = {
      id,
      updatedAt: Date.now(),
      deleted: true,
      card: history.find((card) => card.id === id) ?? queue[0],
    }
    setHistory((current) => current.filter((card) => card.id !== id))
    await putHistory(record).catch(() => undefined)
    if (passcode) void deleteRemoteHistory(passcode, syncKey, id).catch(() => undefined)
  }

  function flash(message: string) {
    setToast(message)
    window.setTimeout(() => setToast(null), 2200)
  }

  async function copySummary() {
    const lines = psaExportLines(queue)
    await navigator.clipboard.writeText(lines.join('\n'))
    flash(`Copied ${lines.length} PSA ${lines.length === 1 ? 'entry' : 'entries'}`)
  }

  const pendingCount = useMemo(
    () => queue.filter((card) => card.status === 'queued' || card.status === 'analyzing').length,
    [queue],
  )

  if (!unlocked) {
    return <PasscodeScreen busy={authBusy} error={authError} onSubmit={(value) => void handleUnlock(value)} onDemo={enterDemo} />
  }

  return (
    <div className="mx-auto min-h-dvh max-w-lg pb-36">
      <header className="glass sticky top-0 z-30 border-b border-white/5 px-4 pb-3 safe-top">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-400">SlabOrRaw</p>
            <h1 className="text-xl font-semibold tracking-tight text-white">Snap desk</h1>
          </div>
          <button type="button" onClick={() => setSettingsOpen(true)} className="flex h-11 items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 text-sm text-white">
            <Settings2 size={16} />
            ${settings.gradingFee}
          </button>
        </div>
      </header>

      <main className="px-4 pt-4">
        {demoMode ? (
          <p className="mb-3 rounded-2xl bg-amber-400/10 px-3 py-2 text-sm text-amber-100">EXAMPLE DATA — sample cards, not live comps.</p>
        ) : null}

        {tab === 'collection' ? (
          <CollectionPanel
            cards={history}
            onOpen={setSelectedId}
            onExport={() => {
              void navigator.clipboard.writeText(psaExportLines(history).join('\n'))
              downloadText('slaborraw-collection.csv', queueToCsv(history, settings), 'text/csv')
              flash('Collection exported')
            }}
          />
        ) : null}

        {tab === 'snap' ? (
        <section className="rounded-[28px] border border-white/8 bg-[#1e293b] p-4">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="flex h-28 w-full flex-col items-center justify-center rounded-[24px] bg-emerald-400 text-slate-950"
          >
            <Camera size={28} />
            <span className="mt-1 text-base font-semibold">Snap card</span>
          </button>
          <div className="mt-3 flex items-center justify-between text-sm text-slate-300">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={frontBack} onChange={(event) => setFrontBack(event.target.checked)} className="size-4 accent-emerald-400" />
              Front + back
            </label>
            <span>{pendingCount ? `${pendingCount} researching` : 'Ready'}</span>
          </div>
          <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={(event) => { void handleFiles(event.target.files); event.target.value = '' }} />
          <input ref={backRef} type="file" accept="image/*" capture="environment" hidden onChange={(event) => { void handleFiles(event.target.files, true); event.target.value = '' }} />
        </section>
        ) : null}

        {tab !== 'collection' ? (
        <>
        <div className="mt-4 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-white">Queue</h2>
          <button type="button" onClick={() => setQueue([])} className="mr-auto ml-3 text-xs text-slate-400">Clear queue</button>
          <div className="flex gap-2">
            <button type="button" onClick={() => setTableView((value) => !value)} className="rounded-full border border-white/10 p-2 text-slate-200">
              {tableView ? <LayoutGrid size={16} /> : <Rows3 size={16} />}
            </button>
            <button type="button" onClick={() => void copySummary()} className="rounded-full bg-white px-3 py-2 text-xs font-semibold text-slate-950">Export</button>
            <button type="button" onClick={() => downloadText('slaborraw-queue.csv', queueToCsv(queue, settings), 'text/csv')} className="rounded-full border border-white/10 p-2 text-slate-200">
              <Download size={16} />
            </button>
          </div>
        </div>

        <div className="mt-3 space-y-3">
          {tableView ? <CompactTable queue={queue} settings={settings} onOpen={setSelectedId} /> : null}
          {!tableView && queue.map((card) => (
            <CardTile
              key={card.id}
              card={card}
              settings={settings}
              onOpen={() => setSelectedId(card.id)}
              onPrice={(grade) => setPriceTarget({ cardId: card.id, grade })}
            />
          ))}
          {!queue.length ? <p className="py-10 text-center text-sm text-slate-500">Snap a card to start the queue.</p> : null}
        </div>
        </>
        ) : null}
      </main>

      <nav className="glass fixed inset-x-0 bottom-0 z-30 border-t border-white/5 px-3 pt-2 safe-bottom">
        <div className="mx-auto grid max-w-lg grid-cols-3 gap-2">
          <TabButton active={tab === 'snap'} label="Snap" icon={<ScanLine size={16} />} onClick={() => setTab('snap')} />
          <TabButton active={tab === 'queue'} label="Queue" icon={<Rows3 size={16} />} onClick={() => setTab('queue')} />
          <TabButton active={tab === 'collection'} label="Collection" icon={<Library size={16} />} onClick={() => setTab('collection')} />
        </div>
        {tab === 'snap' ? (
          <div className="mx-auto mt-2 flex max-w-lg items-center gap-2">
            <button type="button" onClick={() => fileRef.current?.click()} className="h-12 flex-1 rounded-2xl bg-emerald-400 text-sm font-semibold text-slate-950">
              Snap
            </button>
            {addBackId ? (
              <button type="button" onClick={() => backRef.current?.click()} className="h-12 rounded-2xl border border-white/10 px-4 text-sm font-semibold text-white">
                Add back
              </button>
            ) : null}
          </div>
        ) : null}
      </nav>

      {toast ? <div className="fixed bottom-24 left-1/2 z-40 -translate-x-1/2 rounded-full bg-white px-4 py-2 text-sm font-medium text-slate-950">{toast}</div> : null}

      <Suspense fallback={null}>
        <DetailSheet
          card={selected}
          settings={settings}
          onClose={() => setSelectedId(null)}
          onNote={(value) => selected && patch(selected.id, { textOverride: value })}
          onPrice={(grade) => selected && setPriceTarget({ cardId: selected.id, grade })}
          onHolding={(kind, label) => {
            if (!selected) return
            const next = { ...selected, holdingKind: kind, holdingLabel: label, needsPriceRefresh: true, heldPrice: null, priceUpdatedAt: Date.now() }
            setHistory((current) => current.map((card) => (card.id === selected.id ? next : card)))
            void putHistory({ id: next.id, updatedAt: Date.now(), deleted: false, card: next })
            void refreshHeldPrice(next.id)
          }}
          onRemove={() => selected && void removeHistory(selected.id)}
        />
        <PriceSheet
          card={priceIdentity}
          grade={priceTarget?.grade ?? null}
          onClose={() => setPriceTarget(null)}
          onCopied={() => flash('Search copied, paste it in')}
        />
        <SettingsSheet
          open={settingsOpen}
          settings={settings}
          syncKey={syncKey}
          onClose={() => setSettingsOpen(false)}
          onChange={setSettings}
          onSyncKey={(key) => {
            saveSyncKey(key)
            setSyncKey(key)
          }}
        />
      </Suspense>
    </div>
  )
}

function TabButton({ active, label, icon, onClick }: { active: boolean; label: string; icon: ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex h-11 items-center justify-center gap-1 rounded-2xl text-xs font-semibold ${active ? 'bg-white text-slate-950' : 'text-slate-300'}`}
    >
      {icon}
      {label}
    </button>
  )
}

function CompactTable({ queue, settings, onOpen }: { queue: QueueCard[]; settings: RoiSettings; onOpen: (id: string) => void }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-white/8">
      {queue.map((card) => {
        const roi = card.analysis ? computeRoi(card.analysis, settings) : null
        const verdict = card.analysis && roi ? computeVerdict(card.analysis, roi) : null
        return (
          <button key={card.id} type="button" onClick={() => onOpen(card.id)} className="flex w-full items-center justify-between border-b border-white/5 px-3 py-3 text-left text-sm last:border-0">
            <span className="truncate text-white">{card.analysis?.identification.playerOrPokemon || card.previewName || 'Card'}</span>
            <span className="text-slate-300">{verdict?.label || card.stageLabel || card.status}</span>
            <span className="tabular-nums text-emerald-300">{formatMoney(roi?.netPsa10)}</span>
          </button>
        )
      })}
    </div>
  )
}

function newCard(image: string, awaitingBack: boolean): QueueCard {
  return {
    id: crypto.randomUUID(),
    status: awaitingBack ? 'queued' : 'queued',
    error: null,
    images: [image],
    textOverride: '',
    textOnly: '',
    analysis: null,
    example: false,
    createdAt: Date.now(),
    stage: null,
    stageLabel: awaitingBack ? 'Need back' : 'Queued',
    previewName: null,
    previewIdentification: null,
    previewComps: null,
    awaitingBack,
    holdingKind: 'raw',
    holdingLabel: '',
    quantity: 1,
    heldPrice: null,
    priceUpdatedAt: null,
    pricePoints: [],
    needsPriceRefresh: false,
    collectionKey: null,
  }
}

async function persist(queue: QueueCard[]) {
  const stored: StoredCard[] = []
  for (const card of queue) {
    const imageIds: string[] = []
    for (const [index, src] of card.images.entries()) {
      const id = `${card.id}-${index}`
      if (src.startsWith('blob:')) {
        const blob = await (await fetch(src)).blob()
        await saveImage(id, blob)
      }
      imageIds.push(id)
    }
    const { images: _images, ...rest } = card
    stored.push({ ...rest, imageIds, status: card.status === 'analyzing' ? 'queued' : card.status })
  }
  await saveCards(stored)
}

async function restoreQueue(): Promise<QueueCard[]> {
  try {
    const stored = await loadCards()
    const cards: QueueCard[] = []
    for (const item of stored) {
      const images: string[] = []
      for (const id of item.imageIds) {
        const blob = await loadImage(id)
        if (blob) images.push(URL.createObjectURL(blob))
      }
      const { imageIds: _imageIds, ...rest } = item
      cards.push({
        ...rest,
        images,
        status: rest.status === 'analyzing' ? 'queued' : rest.status,
        stage: rest.stage ?? null,
        stageLabel: rest.stageLabel ?? null,
        previewName: rest.previewName ?? null,
        previewIdentification: rest.previewIdentification ?? null,
        previewComps: rest.previewComps ?? null,
        awaitingBack: rest.awaitingBack ?? false,
      })
    }
    return cards
  } catch {
    return []
  }
}
