import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { Download, Home, LayoutGrid, Library, Rows3, ScanLine, Settings2, Tag } from 'lucide-react'
import { HomeScreen } from './components/HomeScreen'
import { OpportunitiesScreen } from './components/OpportunitiesScreen'
import { CardLookupPage } from './components/CardLookupPage'
import { SettingsPanel } from './components/SettingsPanel'
import { CardTile } from './components/CardTile'
import { CollectionPanel } from './components/CollectionPanel'
import { ManualSearch } from './components/ManualSearch'
import { ReviewScans } from './components/ReviewScans'
import { SetEditSheet } from './components/SetEditSheet'
import type { ChecklistHit, SetSuggestion } from './lib/api'
import { ScanScreen } from './components/ScanScreen'
import { cardCollectionKey, holdingFromIdentification, withCollectionDefaults } from './lib/collection'
import { PasscodeScreen } from './components/PasscodeScreen'
import { ANALYZE_CONCURRENCY, REFRESH_CONCURRENCY } from './config'
import { canUseStockImage, hasScanPhoto } from './lib/cardImages'
import { analyzeCard, ebayConnectUrl, ebayStatus, fetchRecentSales, fetchSetParallelDetails, fetchSetParallels, isDemoQuery, lookupCardImage, NeedsBackError, NeedsPickError, pregradeCard, repriceCard, suggestChecklistCard, verifyPasscode, type CertLookup, type RecentSale, type SearchCard } from './lib/api'
import { analysisFromManualLookup, identificationFromManualLookup, manualLookupQuery, type ManualLookupFields } from './lib/manualLookup'
import { DEMO_ANALYSES } from './lib/demoData'
import { isNativeApp } from './lib/native'
import { EbayListSheet } from './components/EbayListSheet'
import type { SetCandidate } from './types'
import { friendlyScanError } from './lib/friendlyError'
import { blobToDataUrl, compressImage, hashBlob, makeThumb } from './lib/compress'
import { loadHistory, putHistory, putHistoryMany, type HistoryRecord } from './lib/historyDb'
import { deleteRemoteHistory, mergeHistory, pullHistory, pullThumb, pushHistory, refreshRemotePrice } from './lib/sync'
import { ensureSyncKey, saveSyncKey } from './lib/syncKey'
import type { SaleGrade } from './lib/searchLinks'
import { loadCards, loadImage, saveCards, saveImage, type StoredCard } from './lib/db'
import { demoQueue } from './lib/demoData'
import { downloadText, psaExportLines, queueToCsv } from './lib/export'
import { computeRoi, formatMoney } from './lib/roi'
import { computeVerdict } from './lib/verdict'
import { clearPasscode, loadPasscode, loadSettings, savePasscode, saveSettings } from './lib/storage'
import type { CardAnalysis, CardIdentification, CardVariant, QueueCard, RawCondition, RoiSettings } from './types'
import { catalogParallels, genericParallels } from '../worker/src/parallelCatalog'
import { correctCardYear } from '../worker/src/cardYear'
import { normalizeSetFields } from './lib/cardLabel'
import { readCueMappings, readSessionSets, rememberCueMapping, rememberSessionSet } from './lib/sessionMemory'

const DetailSheet = lazy(() => import('./components/DetailSheet').then((mod) => ({ default: mod.DetailSheet })))
const PriceSheet = lazy(() => import('./components/PriceSheet').then((mod) => ({ default: mod.PriceSheet })))
const VariantPicker = lazy(() => import('./components/VariantPicker').then((mod) => ({ default: mod.VariantPicker })))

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
  const [tab, setTab] = useState<'home' | 'snap' | 'queue' | 'collection' | 'settings' | 'opportunities'>('home')
  const [lookup, setLookup] = useState<null | {
    identification: CardIdentification
    imageUrl: string | null
    stockImage: boolean
    comps: CardAnalysis['comps'] | null
    sales: RecentSale[]
    error: string | null
    busy: boolean
  }>(null)
  const [syncKey, setSyncKey] = useState(() => ensureSyncKey())
  const [priceTarget, setPriceTarget] = useState<{ cardId: string; grade: SaleGrade } | null>(null)
  const [ready, setReady] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [tableView, setTableView] = useState(false)
  const frontBack = false
  const [toast, setToast] = useState<string | null>(null)
  const [addBackId, setAddBackId] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [refreshDone, setRefreshDone] = useState(0)
  const [refreshTotal, setRefreshTotal] = useState(0)
  const [refreshingId, setRefreshingId] = useState<string | null>(null)
  const [slabMode, setSlabMode] = useState(false)
  const [fastMode, setFastMode] = useState(true)
  const [backScanMode, setBackScanMode] = useState(false)
  const [reviewOpen, setReviewOpen] = useState(false)
  const [searchTarget, setSearchTarget] = useState<string | 'new' | null>(null)
  const [variantId, setVariantId] = useState<string | null>(null)
  const [variantOptions, setVariantOptions] = useState<CardVariant[]>([])
  const [variantLoading, setVariantLoading] = useState(false)
  const [setEditId, setSetEditId] = useState<string | null>(null)
  const [setEditMode, setSetEditMode] = useState<'full' | 'set'>('full')
  const [pricingDebugOpen, setPricingDebugOpen] = useState(false)
  const [lockedSet, setLockedSet] = useState<{ year: string; manufacturer: string; setName: string; sport: string; label: string } | null>(() => {
    try {
      const raw = localStorage.getItem('slaborraw.setLock')
      return raw ? JSON.parse(raw) as { year: string; manufacturer: string; setName: string; sport: string; label: string } : null
    } catch {
      return null
    }
  })
  const [setLockOpen, setSetLockOpen] = useState(false)
  const [ebayCardId, setEbayCardId] = useState<string | null>(null)
  const [ebayLabel, setEbayLabel] = useState('Not connected')
  const [scanHint, setScanHint] = useState<string | null>(null)
  const [undo, setUndo] = useState<{ card: QueueCard; where: 'queue' | 'collection' } | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const queueRef = useRef<QueueCard[]>([])
  const stockLookups = useRef(new Set<string>()).current
  const historyRef = useRef<QueueCard[]>([])
  const refreshAbort = useRef<AbortController | null>(null)
  const running = useRef(0)
  const objectUrls = useRef<string[]>([])

  const selected = queue.find((card) => card.id === selectedId) ?? history.find((card) => card.id === selectedId) ?? null
  useEffect(() => {
    if (!selectedId) return
    void ensureStockImage(selectedId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, passcode])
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
    const locked = unlocked && (tab === 'snap' || reviewOpen)
    document.documentElement.classList.toggle('scanner-active', locked)
    document.body.classList.toggle('scanner-active', locked)
    return () => {
      document.documentElement.classList.remove('scanner-active')
      document.body.classList.remove('scanner-active')
    }
  }, [unlocked, tab, reviewOpen])

  useEffect(() => {
    historyRef.current = history
  }, [history])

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
    if (tab !== 'settings' || !passcode || demoMode) return
    void ebayStatus(passcode, syncKey).then((status) => {
      setEbayLabel(status.connected ? `Connected · ${status.env}` : status.configured ? `Not connected · ${status.env}` : 'eBay keys are not configured')
    }).catch(() => setEbayLabel('eBay status unavailable'))
  }, [tab, passcode, demoMode, syncKey])

  useEffect(() => {
    if (!ready || !unlocked || demoMode || !passcode) return
    pump(passcode)
  }, [queue, ready, unlocked, demoMode, passcode])

  useEffect(() => {
    if (!variantId) {
      setVariantOptions([])
      setVariantLoading(false)
      return
    }
    const card = queue.find((item) => item.id === variantId) ?? history.find((item) => item.id === variantId)
    const identification = variantId === 'lookup' ? lookup?.identification : (card?.analysis?.identification ?? card?.previewIdentification)
    if (!identification) return
    const local = catalogParallels({
      year: identification.year,
      manufacturer: identification.manufacturer,
      setName: identification.setName,
      sport: identification.sportOrCategory,
    }) ?? genericParallels()
    if (!passcode || demoMode) {
      setVariantOptions(local.length > (identification.variants?.length ?? 0) ? local : (identification.variants?.length ? identification.variants : local))
      return
    }
    let cancelled = false
    setVariantLoading(true)
    void fetchSetParallelDetails(passcode, {
      year: identification.year,
      manufacturer: identification.manufacturer,
      set: identification.setName,
      sport: identification.sportOrCategory,
    }).then(({ parallels, source }) => {
      if (cancelled) return
      if (source) localStorage.setItem('slaborraw.parallelSource', source)
      const next = parallels.length ? parallels : local
      setVariantOptions(next)
      const nextId = { ...identification, variants: next }
      if (variantId === 'lookup') {
        setLookup((current) => current ? { ...current, identification: { ...current.identification, variants: next } } : current)
        return
      }
      setQueue((cards) => cards.map((item) => item.id === variantId ? { ...item, previewIdentification: nextId, analysis: item.analysis ? { ...item.analysis, identification: nextId } : item.analysis } : item))
      setHistory((cards) => cards.map((item) => item.id === variantId ? { ...item, previewIdentification: nextId, analysis: item.analysis ? { ...item.analysis, identification: nextId } : item.analysis } : item))
    }).catch(() => {
      if (!cancelled) setVariantOptions(local)
    }).finally(() => {
      if (!cancelled) setVariantLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [variantId, passcode, demoMode])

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
      const cacheKey = images.length
        ? (await Promise.all(images.map(async (src) => hashBlob(await (await fetch(src)).blob())))).join(':')
        : card.textOnly
      const analysis = await analyzeCard(
        code,
        {
          images,
          textOverride: card.textOverride || undefined,
          textOnly: card.textOnly || undefined,
          cacheKey: lockedSet ? `${cacheKey}|lock:${lockedSet.label}` : cacheKey,
          lockedSet: lockedSet ?? undefined,
          sessionSets: readSessionSets(),
          cueMappings: readCueMappings(),
          backScan: card.textOverride.startsWith('Back scan:'),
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
      const confirmed = images.length >= 2
        ? {
            ...analysis,
            identification: {
              ...analysis.identification,
              confidence: 'high' as const,
              setConfidence: 'high' as const,
              needsBack: false,
              manualVerified: analysis.identification.manualVerified || images.length >= 2,
            },
          }
        : analysis
      let identified = { ...confirmed, identification: confirmed.identification.manualVerified ? confirmed.identification : correctCardYear(confirmed.identification) }
      let soldSales = undefined as QueueCard['soldSales']
      let priceSource = undefined as string | undefined
      if (isNativeApp()) {
        try {
          const comps = await repriceCard(code, identified.identification)
          identified = { ...identified, comps }
          soldSales = comps.sales
          priceSource = comps.source
        } catch {
          // Keep the Worker comps if the phone lookup fails.
        }
      }
      const finished = { ...card, images: card.images, stockImage: card.images.length ? false : card.stockImage, status: 'done' as const, analysis: identified, error: null, stage: null, stageLabel: null, awaitingBack: false, previewName: identified.identification.playerOrPokemon, previewIdentification: identified.identification, pricePending: false, soldSales, priceSource, heldPrice: identified.comps.raw.saleCount > 0 ? identified.comps.raw.average : null }
      patch(card.id, finished)
      if (identified.identification.setConfidence === 'high' || identified.identification.manualVerified) rememberSessionSet(identified.identification)
      if (analysis.identification.slabbed || slabMode) void rememberHistory(finished)
    } catch (error) {
      if (error instanceof NeedsPickError) {
        patch(card.id, {
          status: 'done',
          awaitingBack: false,
          analysis: null,
          error: 'Set not confirmed. Pick a candidate or search.',
          stageLabel: 'Unconfirmed set',
          previewName: error.identification.playerOrPokemon || null,
          previewIdentification: error.identification,
        })
        return
      }
      if (error instanceof NeedsBackError) {
        patch(card.id, {
          status: 'done',
          awaitingBack: true,
          analysis: null,
          error: error.reason || 'Scan the back to confirm this match.',
          stageLabel: 'Scan back',
          previewName: error.identification?.playerOrPokemon || null,
          previewIdentification: error.identification,
        })
        setScanHint('Scan the back to confirm')
        return
      }
      const message = friendlyScanError(error instanceof Error ? error.message : 'Analysis failed')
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

  async function handleFiles(files: FileList | Blob[] | null, asBack = false) {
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

      const waiting = queueRef.current.find((card) => card.awaitingBack)
      if (waiting) {
        const images = [...waiting.images, url]
        if (waiting.pregradePending) {
          patch(waiting.id, { images, awaitingBack: false, pregradePending: false })
          void runPregrade(waiting.id, images)
        } else {
          // Front stays images[0]; the back is images[1] for re-identify and later pre-grade.
          patch(waiting.id, {
            images,
            awaitingBack: false,
            status: demoMode ? 'done' : 'queued',
            analysis: null,
            error: null,
            stageLabel: 'Queued',
            previewIdentification: null,
          })
        }
        flash('Back captured')
        continue
      }

      const card = { ...newCard(url, frontBack), textOverride: backScanMode ? 'Back scan: read card number, set, year, and copyright.' : '' }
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
    historyRef.current = [next, ...historyRef.current.filter((item) => item.id !== next.id)]
    await putHistory(record).catch(() => undefined)
    void uploadHistory(record)
    if (next.holdingKind !== 'raw' && passcode) void refreshHeldPrice(next.id).catch(() => undefined)
  }

  async function applyRefreshedCard(id: string, remoteCard?: QueueCard) {
    const local = historyRef.current.find((item) => item.id === id)
    if (!local) return
    let nextCard = remoteCard
    if (!nextCard && passcode) {
      const remote = await pullHistory(passcode, syncKey)
      nextCard = remote.find((record) => record.id === id)?.card
    }
    if (!nextCard) return
    const card = withCollectionDefaults({ ...nextCard, images: local.images })
    setHistory((current) => current.map((item) => (item.id === id ? card : item)))
    historyRef.current = historyRef.current.map((item) => (item.id === id ? card : item))
    await putHistory({ id, updatedAt: Date.now(), deleted: false, card }).catch(() => undefined)
  }

  async function refreshHeldPrice(id: string, signal?: AbortSignal) {
    if (!passcode) return
    const local = historyRef.current.find((item) => item.id === id)
    try {
      const result = await refreshRemotePrice(passcode, syncKey, id, signal)
      await applyRefreshedCard(id, result.card)
    } catch (error) {
      if (signal?.aborted) return
      const message = error instanceof Error ? error.message : 'Price refresh failed'
      if (message.includes('not in cloud backup') && local) {
        await uploadHistory({ id: local.id, updatedAt: Date.now(), deleted: false, card: local })
        const retry = await refreshRemotePrice(passcode, syncKey, id, signal)
        await applyRefreshedCard(id, retry.card)
        return
      }
      throw error
    }
  }


  function stockQueryFor(identification: CardIdentification) {
    const parallel = identification.officialParallel && !/^base$/i.test(identification.officialParallel) ? identification.officialParallel : ''
    return {
      year: identification.year,
      set: [identification.manufacturer, identification.setName].filter(Boolean).join(' '),
      player: identification.playerOrPokemon,
      number: identification.cardNumber,
      variant: [parallel, identification.printRun].filter(Boolean).join(' ') || undefined,
      sport: identification.sportOrCategory,
    }
  }

  function storeCardUpdate(id: string, update: (card: QueueCard) => QueueCard) {
    setQueue((cards) => cards.map((card) => (card.id === id ? update(card) : card)))
    queueRef.current = queueRef.current.map((card) => (card.id === id ? update(card) : card))
    if (historyRef.current.some((card) => card.id === id)) {
      const nextHistory = historyRef.current.map((card) => (card.id === id ? update(card) : card))
      historyRef.current = nextHistory
      setHistory(nextHistory)
      const saved = nextHistory.find((card) => card.id === id)
      if (saved) void putHistory({ id, updatedAt: Date.now(), deleted: false, card: saved }).catch(() => undefined)
    }
  }


  /** Fill in a stock image for a card that has no photo of its own. Never touches a scanned photo. */
  async function ensureStockImage(id: string, options: { replaceStock?: boolean } = {}) {
    if (!passcode || demoMode) return
    const card = queueRef.current.find((item) => item.id === id) ?? historyRef.current.find((item) => item.id === id)
    if (!card || !canUseStockImage(card)) return
    if (card.images.length && !options.replaceStock) return
    const identification = card.analysis?.identification ?? card.previewIdentification
    if (!identification) return
    const key = `${id}:${identification.officialParallel ?? ''}:${identification.printRun ?? ''}`
    if (stockLookups.has(key)) return
    stockLookups.add(key)
    try {
      const image = await lookupCardImage(passcode, stockQueryFor(identification))
      const latest = queueRef.current.find((item) => item.id === id) ?? historyRef.current.find((item) => item.id === id)
      if (!latest || hasScanPhoto(latest.images)) return
      const latestId = latest.analysis?.identification ?? latest.previewIdentification
      if ((latestId?.officialParallel ?? '') !== (identification.officialParallel ?? '') || (latestId?.printRun ?? '') !== (identification.printRun ?? '')) return
      if (image.imageUrl) {
        if (latest.images.length && !latest.stockImage) return
        storeCardUpdate(id, (item) => ({ ...item, images: [image.imageUrl!], stockImage: true }))
      } else if (options.replaceStock && latest.stockImage) {
        // No stock image for this parallel: drop the previous parallel's stock image rather than show the wrong one.
        storeCardUpdate(id, (item) => ({ ...item, images: [], stockImage: false }))
      }
    } catch {
      // Leave the placeholder in place.
    } finally {
      stockLookups.delete(key)
    }
  }

  async function refreshOneCard(id: string) {
    if (!passcode || demoMode) {
      flash('Demo cards keep sample prices')
      return
    }
    const card = queueRef.current.find((item) => item.id === id) ?? historyRef.current.find((item) => item.id === id)
    const identification = card?.analysis?.identification ?? card?.previewIdentification
    if (!card || !identification) {
      flash('Card cannot be refreshed')
      return
    }
    setRefreshingId(id)
    try {
      // Same path as a new price lookup: the phone's eBay sold search first, then the Worker.
      await repriceIdentity(id, identification, card)
      await ensureStockImage(id)
      const latest = queueRef.current.find((item) => item.id === id) ?? historyRef.current.find((item) => item.id === id)
      const found = Boolean(latest?.analysis && (latest.analysis.comps.raw.saleCount || latest.analysis.comps.psa9.saleCount || latest.analysis.comps.psa10.saleCount))
      flash(found ? 'Price updated' : 'No sales found')
    } catch (error) {
      flash(error instanceof Error ? error.message : 'Price refresh failed')
    } finally {
      setRefreshingId(null)
    }
  }

  async function refreshCollectionPrices() {
    if (refreshing) return
    const targets = historyRef.current.filter((card) => !card.example && card.analysis)
    if (!targets.length) {
      flash(demoMode ? 'Demo cards keep sample prices' : 'No cards to refresh')
      return
    }
    if (!passcode || demoMode) {
      flash('Unlock with the passcode to refresh live prices')
      return
    }
    const controller = new AbortController()
    refreshAbort.current = controller
    setRefreshing(true)
    setRefreshDone(0)
    setRefreshTotal(targets.length)
    let completed = 0
    let failed = 0
    const queue = [...targets]
    async function worker() {
      while (queue.length && !controller.signal.aborted) {
        const card = queue.shift()
        if (!card) return
        try {
          const identification = card.analysis?.identification ?? card.previewIdentification
          if (!identification) throw new Error('Card cannot be refreshed')
          await repriceIdentity(card.id, identification, card)
          await ensureStockImage(card.id)
        } catch {
          if (!controller.signal.aborted) failed += 1
        }
        if (controller.signal.aborted) return
        completed += 1
        setRefreshDone(completed)
      }
    }
    await Promise.all(Array.from({ length: Math.min(1, REFRESH_CONCURRENCY, targets.length) }, () => worker()))
    const cancelled = controller.signal.aborted
    refreshAbort.current = null
    setRefreshing(false)
    if (cancelled) flash(`Refresh stopped at ${completed} / ${targets.length}`)
    else if (failed) flash(`Updated ${completed - failed} of ${targets.length} cards`)
    else flash('Collection prices updated')
  }

  function cancelRefresh() {
    refreshAbort.current?.abort()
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

  function pickCandidate(id: string, candidate: SetCandidate) {
    const current = queueRef.current.find((card) => card.id === id) ?? historyRef.current.find((card) => card.id === id)
    const identification = current?.analysis?.identification ?? current?.previewIdentification
    if (!current || !identification) return
    const normalizedSet = normalizeSetFields({
      year: candidate.year || identification.year,
      manufacturer: candidate.manufacturer || identification.manufacturer,
      setName: candidate.setName || identification.setName,
      sportOrCategory: identification.sportOrCategory,
    })
    const nextId = {
      ...identification,
      year: normalizedSet.year,
      manufacturer: normalizedSet.manufacturer,
      setName: normalizedSet.setName,
      playerOrPokemon: candidate.player || identification.playerOrPokemon,
      sportOrCategory: candidate.sportOrCategory || identification.sportOrCategory,
      hedgeCardId: candidate.cardId ?? identification.hedgeCardId ?? null,
      subsetInsert: candidate.subsetInsert ?? identification.subsetInsert,
      cardNumber: candidate.cardNumber || identification.cardNumber,
      officialParallel: candidate.officialParallel ?? null,
      printRun: candidate.printRun ?? identification.printRun,
      setConfidence: 'high' as const,
      confidence: 'high' as const,
      manualVerified: true,
      needsBack: false,
      candidateSets: [],
      verificationSources: ['manual'],
      decisionSteps: identification.decisionSteps
        ? { ...identification.decisionSteps, setGuess: [normalizedSet.year, normalizedSet.manufacturer, normalizedSet.setName].filter(Boolean).join(' '), setQuestion: null }
        : identification.decisionSteps,
    }
    rememberSessionSet(nextId)
    rememberCueMapping([identification.manufacturer, identification.setName, identification.sportOrCategory].filter(Boolean).join(' '), nextId)
    patch(id, {
      previewIdentification: nextId,
      previewName: nextId.playerOrPokemon,
      analysis: current.analysis ? { ...current.analysis, identification: nextId } : current.analysis,
      awaitingBack: false,
      status: 'analyzing',
      stageLabel: 'Repricing',
      error: null,
    })
    void repriceIdentity(id, nextId, current)
  }

  function retryCard(id: string) {
    const card = queueRef.current.find((item) => item.id === id)
    if (card?.previewIdentification?.manualVerified) {
      void priceManualCard(id, card.previewIdentification)
      return
    }
    patch(id, { status: 'queued', awaitingBack: false, error: null, stage: null, stageLabel: 'Queued', analysis: null, previewName: null, previewIdentification: null, previewComps: null })
  }

  function removeQueueCard(id: string) {
    const card = queueRef.current.find((item) => item.id === id)
    if (!card) return
    setQueue((current) => current.filter((item) => item.id !== id))
    setUndo({ card, where: 'queue' })
    setToast('Scan removed')
    window.setTimeout(() => setUndo((current) => (current?.card.id === id ? null : current)), 5000)
  }

  function removeCollectionCard(id: string) {
    const card = historyRef.current.find((item) => item.id === id)
    if (!card) return
    void removeHistory(id)
    setUndo({ card, where: 'collection' })
    setToast('Removed from collection')
    window.setTimeout(() => setUndo((current) => (current?.card.id === id ? null : current)), 5000)
  }

  function undoRemove() {
    if (!undo) return
    if (undo.where === 'queue') setQueue((current) => [undo.card, ...current.filter((card) => card.id !== undo.card.id)])
    else {
      setHistory((current) => [undo.card, ...current.filter((card) => card.id !== undo.card.id)])
      void putHistory({ id: undo.card.id, updatedAt: Date.now(), deleted: false, card: undo.card })
      if (passcode) void pushHistory(passcode, syncKey, { id: undo.card.id, updatedAt: Date.now(), deleted: false, card: undo.card }).catch(() => undefined)
    }
    setUndo(null)
    setToast(null)
  }

  async function copySummary() {
    const lines = psaExportLines(queue)
    await navigator.clipboard.writeText(lines.join('\n'))
    flash(`Copied ${lines.length} PSA ${lines.length === 1 ? 'entry' : 'entries'}`)
  }

  if (!unlocked) {
    return <PasscodeScreen busy={authBusy} error={authError} onSubmit={(value) => void handleUnlock(value)} onDemo={enterDemo} />
  }

  const scanCards = queue.filter((card) => card.images.length || card.textOnly || card.analysis)

  async function connectEbay() {
    if (!passcode) return
    try {
      const url = await ebayConnectUrl(passcode, syncKey)
      window.location.href = url
    } catch (error) {
      flash(error instanceof Error ? error.message : 'Could not start eBay sign-in')
    }
  }

  async function startPregrade(id: string) {
    const card = queueRef.current.find((item) => item.id === id) ?? historyRef.current.find((item) => item.id === id)
    if (!card) return
    if (card.images.length < 2) {
      const update = { awaitingBack: true, pregradePending: true, error: 'Scan the back for the pre-grade.', stageLabel: 'Scan back' }
      patch(id, update)
      setHistory((current) => current.map((item) => (item.id === id ? { ...item, ...update } : item)))
      setScanHint('Scan the back for the pre-grade')
      setSelectedId(null)
      setTab('snap')
      return
    }
    await runPregrade(id, card.images)
  }

  async function runPregrade(id: string, images: string[]) {
    if (!passcode || demoMode) return
    patch(id, { pregradePending: true })
    setHistory((current) => current.map((card) => (card.id === id ? { ...card, pregradePending: true } : card)))
    try {
      const dataUrls = await Promise.all(images.map(async (src) => (src.startsWith('data:') ? src : blobToDataUrl(await (await fetch(src)).blob()))))
      const pregrade = await pregradeCard(passcode, dataUrls)
      patch(id, { pregrade, pregradePending: false, retakeGuidance: pregrade.usable ? [] : pregrade.retakeGuidance })
      setHistory((current) => current.map((card) => (card.id === id ? { ...card, pregrade, pregradePending: false, retakeGuidance: pregrade.usable ? [] : pregrade.retakeGuidance } : card)))
      if (!pregrade.usable) {
        setScanHint(pregrade.retakeGuidance[0] || 'Retake the photos')
        setTab('snap')
      } else {
        setScanHint(null)
      }
    } catch (error) {
      patch(id, { pregradePending: false })
      flash(error instanceof Error ? error.message : 'Pre-grade failed')
    }
  }

  async function applyManualSet(
    id: string,
    next: { set: SetSuggestion; cardNumber: string; checklist: ChecklistHit | null },
  ) {
    const current = queueRef.current.find((card) => card.id === id) ?? historyRef.current.find((card) => card.id === id)
    const identification = current?.analysis?.identification ?? current?.previewIdentification
    setSetEditId(null)
    if (!current || !identification) return
    const setOnly = setEditMode === 'set'
    const normalizedSet = normalizeSetFields({
      year: next.set.year || identification.year,
      manufacturer: next.set.manufacturer || identification.manufacturer,
      setName: next.set.setName || identification.setName,
      sportOrCategory: (next.set.sport as CardIdentification['sportOrCategory']) || identification.sportOrCategory,
    })
    const nextId: CardIdentification = {
      ...identification,
      year: normalizedSet.year,
      manufacturer: normalizedSet.manufacturer,
      setName: normalizedSet.setName,
      sportOrCategory: (normalizedSet.sportOrCategory as CardIdentification['sportOrCategory']) || identification.sportOrCategory,
      cardNumber: setOnly ? identification.cardNumber : (next.checklist?.cardNumber || next.cardNumber),
      playerOrPokemon: setOnly ? identification.playerOrPokemon : (next.checklist?.playerOrPokemon || identification.playerOrPokemon),
      subsetInsert: setOnly ? identification.subsetInsert : (next.checklist?.subsetInsert ?? identification.subsetInsert),
      officialParallel: identification.officialParallel,
      printRun: identification.printRun,
      variants: setOnly ? identification.variants : (next.checklist?.parallels?.length ? next.checklist.parallels : identification.variants),
      setConfidence: 'high' as const,
      confidence: 'high' as const,
      manualVerified: true,
      needsBack: false,
      candidateSets: [],
      verificationSources: ['manual'],
      decisionSteps: identification.decisionSteps
        ? { ...identification.decisionSteps, setGuess: [normalizedSet.year, normalizedSet.manufacturer, normalizedSet.setName].filter(Boolean).join(' '), setQuestion: null }
        : identification.decisionSteps,
    }
    rememberSessionSet(nextId)
    rememberCueMapping([identification.manufacturer, identification.setName, identification.sportOrCategory].filter(Boolean).join(' '), nextId)
    await repriceIdentity(id, nextId, current)
    if (passcode && !demoMode) {
      const parallels = await fetchSetParallels(passcode, {
        year: nextId.year,
        manufacturer: nextId.manufacturer,
        set: nextId.setName,
        sport: nextId.sportOrCategory,
      }).catch(() => [])
      if (parallels.length) {
        const mergeParallels = (card: QueueCard) => {
          if (card.id !== id) return card
          const latestId = card.analysis?.identification ?? card.previewIdentification
          if (!latestId) return card
          const updatedId = { ...latestId, variants: parallels }
          return {
            ...card,
            previewIdentification: updatedId,
            analysis: card.analysis ? { ...card.analysis, identification: updatedId } : card.analysis,
          }
        }
        setQueue((cards) => cards.map(mergeParallels))
        setHistory((cards) => cards.map(mergeParallels))
      }
    }
  }


  async function applyLookupVariant(variant: CardVariant, isAuto: boolean) {
    const current = lookup
    setVariantId(null)
    if (!current) return
    const identification = current.identification
    const nextId: CardIdentification = {
      ...identification,
      officialParallel: variant.officialParallel,
      printRun: variant.printRun,
      subsetInsert: variant.subsetInsert ?? identification.subsetInsert,
      isAuto,
      manualVerified: true,
    }
    setLookup({ ...current, identification: nextId, busy: true, error: null })
    if (!passcode || demoMode) {
      setLookup((state) => state ? { ...state, busy: false } : state)
      return
    }
    try {
      const [comps, image] = await Promise.all([
        repriceCard(passcode, nextId),
        lookupCardImage(passcode, stockQueryFor(nextId)),
      ])
      setLookup((state) => state && state.identification === nextId
        ? { ...state, comps, imageUrl: image.imageUrl, stockImage: Boolean(image.imageUrl), busy: false }
        : state)
    } catch (error) {
      setLookup((state) => state ? { ...state, busy: false, error: friendlyScanError(error instanceof Error ? error.message : 'Pricing failed.') } : state)
    }
  }

  async function applyVariant(id: string, variant: CardVariant, isAuto: boolean) {
    const current = queueRef.current.find((card) => card.id === id) ?? historyRef.current.find((card) => card.id === id)
    const identification = current?.analysis?.identification ?? current?.previewIdentification
    if (!current || !identification) return
    const nextId: CardIdentification = {
      ...identification,
      officialParallel: variant.officialParallel,
      printRun: variant.printRun,
      subsetInsert: variant.subsetInsert ?? identification.subsetInsert,
      isAuto,
      manualVerified: true,
      decisionSteps: identification.decisionSteps
        ? { ...identification.decisionSteps, isParallel: Boolean(variant.officialParallel), isAuto }
        : identification.decisionSteps,
    }
    setVariantId(null)
    await repriceIdentity(id, nextId, current)
    // Manual cards (no scan photo) show the stock image for the chosen parallel when one exists.
    if (!hasScanPhoto(current.images)) await ensureStockImage(id, { replaceStock: true })
  }

  async function repriceIdentity(id: string, identification: CardIdentification, current: QueueCard) {
    const requestId = (current.priceRequestId ?? 0) + 1
    const scanned = current.images.some((src) => src.startsWith('blob:') || src.startsWith('data:') || src.startsWith('capacitor:') || src.startsWith('file:'))
    const pending = {
      ...current,
      images: current.images,
      stockImage: scanned ? false : current.stockImage,
      previewIdentification: identification,
      previewName: identification.playerOrPokemon,
      analysis: current.analysis ? { ...current.analysis, identification } : current.analysis,
      previewComps: null,
      heldPrice: null,
      pricePending: true,
      priceRequestId: requestId,
      stageLabel: 'Looking up…',
      awaitingBack: false,
    }
    setQueue((cards) => cards.map((card) => (card.id === id ? pending : card)))
    setHistory((cards) => cards.map((card) => (card.id === id ? pending : card)))
    if (!passcode || demoMode) {
      const done = { ...pending, pricePending: false, stageLabel: null }
      setQueue((cards) => cards.map((card) => (card.id === id ? done : card)))
      setHistory((cards) => cards.map((card) => (card.id === id ? done : card)))
      return
    }
    try {
      const comps = await repriceCard(passcode, identification)
      const latest = queueRef.current.find((card) => card.id === id) ?? historyRef.current.find((card) => card.id === id)
      if (latest?.priceRequestId !== requestId) return
      const priced = {
        ...pending,
        images: latest.images.length ? latest.images : pending.images,
        stockImage: latest.images.some((src) => src.startsWith('blob:') || src.startsWith('data:')) ? false : pending.stockImage,
        pricePending: false,
        stageLabel: null,
        analysis: {
          identification,
          psaEntryString: '',
          psaManual: {
            year: identification.year,
            brandSet: identification.setName,
            cardNumber: identification.cardNumber,
            playerVariety: identification.playerOrPokemon,
            serialNumberedTo: identification.printRun?.replace(/^\//, '') ?? '',
          },
          comps,
        },
        previewComps: comps,
        soldSales: comps.sales ?? [],
        priceSource: comps.source,
        heldPrice: comps.raw.saleCount > 0 ? comps.raw.average : null,
        priceUpdatedAt: Date.now(),
        status: 'done' as const,
      }
      setQueue((cards) => cards.map((card) => (card.id === id && card.priceRequestId === requestId ? priced : card)))
      setHistory((cards) => cards.map((card) => (card.id === id && card.priceRequestId === requestId ? priced : card)))
      if (historyRef.current.some((card) => card.id === id)) {
        historyRef.current = historyRef.current.map((card) => (card.id === id && card.priceRequestId === requestId ? priced : card))
        const saved = historyRef.current.find((card) => card.id === id)
        if (saved) void putHistory({ id, updatedAt: Date.now(), deleted: false, card: saved }).catch(() => undefined)
      }
    } catch {
      const latest = queueRef.current.find((card) => card.id === id) ?? historyRef.current.find((card) => card.id === id)
      if (latest?.priceRequestId !== requestId) return
      setQueue((cards) => cards.map((card) => (card.id === id ? { ...card, pricePending: false, stageLabel: null } : card)))
      setHistory((cards) => cards.map((card) => (card.id === id ? { ...card, pricePending: false, stageLabel: null } : card)))
      flash('Could not look up sales for that card')
    }
  }

  async function priceManualCard(id: string, identification: CardIdentification) {
    const current = queueRef.current.find((card) => card.id === id)
    const requestId = (current?.priceRequestId ?? 0) + 1
    const nextId = identification.manualVerified ? identification : correctCardYear(identification)
    patch(id, {
      status: 'analyzing',
      error: null,
      awaitingBack: false,
      analysis: null,
      previewIdentification: nextId,
      previewName: nextId.playerOrPokemon,
      previewComps: null,
      heldPrice: null,
      pricePending: true,
      priceRequestId: requestId,
      stage: 'raw',
      stageLabel: 'Looking up…',
      images: current?.images ?? [],
      stockImage: current?.images.length && !current.stockImage ? false : current?.stockImage,
    })
    if (demoMode) {
      const sample = DEMO_ANALYSES[0]
      const analysis = analysisFromManualLookup(nextId, sample.comps)
      patch(id, { status: 'done', analysis, stage: null, stageLabel: null, pricePending: false, heldPrice: analysis.comps.raw.average, priceUpdatedAt: Date.now() })
      return
    }
    if (!passcode) {
      patch(id, { status: 'error', error: 'Unlock the desk, then tap Retry.', stageLabel: 'Error', pricePending: false })
      return
    }
    try {
      const comps = await repriceCard(passcode, nextId)
      const latest = queueRef.current.find((card) => card.id === id)
      if (latest?.priceRequestId !== requestId) return
      const analysis = analysisFromManualLookup(nextId, comps)
      patch(id, {
        status: 'done',
        analysis,
        error: null,
        stage: null,
        stageLabel: null,
        previewComps: comps,
        soldSales: comps.sales ?? [],
        priceSource: comps.source,
        heldPrice: comps.raw.saleCount > 0 ? comps.raw.average : null,
        pricePending: false,
        priceUpdatedAt: Date.now(),
        images: latest.images,
      })
    } catch (error) {
      const latest = queueRef.current.find((card) => card.id === id)
      if (latest?.priceRequestId !== requestId) return
      const message = friendlyScanError(error instanceof Error ? error.message : 'Pricing failed. Tap Retry.')
      patch(id, { status: 'error', error: message, stageLabel: 'Error', pricePending: false })
    }
  }

  async function lookupCard(fields: ManualLookupFields): Promise<string | null> {
    const query = manualLookupQuery(fields)
    let checklist = null
    if (passcode && !demoMode) {
      try {
        const hits = await suggestChecklistCard(passcode, {
          set: fields.picked?.label || fields.setQuery.trim(),
          number: fields.cardNumber.trim(),
          player: fields.player.trim(),
          sport: fields.picked?.sport,
        })
        checklist = hits.find((hit) => hit.cardNumber.replace(/^#/, '') === fields.cardNumber.trim().replace(/^#/, '')) ?? hits[0] ?? null
      } catch {
        checklist = null
      }
    }
    const identification = identificationFromManualLookup(fields, checklist)
    const targetId = searchTarget && searchTarget !== 'new' ? searchTarget : null
    const id = targetId ?? crypto.randomUUID()
    if (targetId) {
      patch(targetId, {
        textOnly: query,
        textOverride: query,
        images: queueRef.current.find((card) => card.id === targetId)?.images ?? [],
        awaitingBack: false,
        status: 'analyzing',
        analysis: null,
        error: null,
        previewName: identification.playerOrPokemon,
        previewIdentification: identification,
        stageLabel: 'Pricing',
      })
    } else {
      const card = {
        ...newCard('', false),
        id,
        images: [],
        textOnly: query,
        textOverride: query,
        status: 'analyzing' as const,
        stageLabel: 'Pricing',
        previewName: identification.playerOrPokemon,
        previewIdentification: identification,
      }
      setQueue((current) => [card, ...current])
    }
    setSearchTarget(null)
    setTab('snap')
    void priceManualCard(id, identification)
    const existing = queueRef.current.find((card) => card.id === id)
    if (passcode && !demoMode && !(existing?.images.length && !existing.stockImage)) {
      void lookupCardImage(passcode, stockQueryFor(identification)).then((image) => {
        if (!image.imageUrl) return
        const current = queueRef.current.find((card) => card.id === id)
        if (current?.images.length && !current.stockImage) return
        patch(id, { images: [image.imageUrl], stockImage: true })
      }).catch(() => undefined)
    }
    return null
  }

  function identificationFromSearch(card: SearchCard): CardIdentification {
    return {
      ...identificationFromManualLookup({
        setQuery: [card.year, card.setName || card.title].filter(Boolean).join(' '),
        player: card.player || card.title,
        cardNumber: card.cardNumber || '—',
        picked: card.setName ? { label: card.title, year: card.year, manufacturer: '', setName: card.setName, sport: 'Other' } : null,
      }, null),
      year: card.year,
      setName: card.setName || card.title,
      playerOrPokemon: card.player || card.title,
      cardNumber: card.cardNumber,
    }
  }

  async function loadLookup(identification: CardIdentification, imageUrl: string | null) {
    setLookup({ identification, imageUrl, stockImage: Boolean(imageUrl), comps: null, sales: [], error: null, busy: true })
    if (!passcode || demoMode) {
      setLookup((current) => current ? { ...current, busy: false, error: demoMode ? 'EXAMPLE DATA — sample cards, not live comps.' : 'Unlock the desk to price this card.' } : current)
      return
    }
    try {
      const [comps, sales, image] = await Promise.all([
        repriceCard(passcode, identification),
        fetchRecentSales(passcode, {
          year: identification.year,
          set: identification.setName,
          player: identification.playerOrPokemon,
          number: identification.cardNumber,
          variant: identification.officialParallel || undefined,
          grade: identification.slabbed && identification.grader && identification.grade
            ? `${identification.grader} ${identification.grade}`
            : undefined,
        }),
        imageUrl ? Promise.resolve({ imageUrl, source: 'search' }) : lookupCardImage(passcode, stockQueryFor(identification)),
      ])
      setLookup({
        identification,
        imageUrl: image.imageUrl,
        stockImage: Boolean(image.imageUrl),
        comps,
        sales,
        error: null,
        busy: false,
      })
    } catch (error) {
      setLookup((current) => current ? { ...current, busy: false, error: friendlyScanError(error instanceof Error ? error.message : 'Pricing failed.') } : current)
    }
  }

  async function openSearchCard(card: SearchCard) {
    await loadLookup(identificationFromSearch(card), card.imageUrl)
  }

  async function openCert(cert: CertLookup) {
    const identification: CardIdentification = {
      ...identificationFromManualLookup({
        setQuery: [cert.year, cert.setName].filter(Boolean).join(' '),
        player: cert.player,
        cardNumber: cert.cardNumber || '—',
        picked: { label: cert.setName, year: cert.year, manufacturer: '', setName: cert.setName, sport: 'Other' },
      }, null),
      officialParallel: cert.variety,
      slabbed: true,
      grader: cert.grader,
      grade: cert.grade,
      certNumber: cert.certNumber,
    }
    await loadLookup(identification, cert.imageUrl)
  }

  async function addLookupToCollection() {
    if (!lookup?.comps) {
      flash('Wait for prices, then add this card.')
      return
    }
    const analysis = analysisFromManualLookup(lookup.identification, lookup.comps)
    const draft = {
      ...newCard('', false),
      images: lookup.imageUrl ? [lookup.imageUrl] : [],
      stockImage: lookup.stockImage,
      status: 'done' as const,
      analysis,
      previewName: lookup.identification.playerOrPokemon,
      previewIdentification: lookup.identification,
      addedToCollection: true,
    }
    const holding = holdingFromIdentification(draft)
    const heldPrice = holding.holdingKind === 'psa10'
      ? lookup.comps.psa10.average
      : holding.holdingKind === 'psa9'
        ? lookup.comps.psa9.average
        : lookup.comps.raw.average
    const card = {
      ...draft,
      ...holding,
      heldPrice,
    }
    await rememberHistory(card)
    if (!card.images.length) void ensureStockImage(card.id)
    flash('Added to collection')
    setTab('collection')
    setLookup(null)
  }

  async function commitScans(lotName: string | null) {
    for (const card of scanCards) {
      if (!card.analysis) continue
      await rememberHistory({ ...card, lotName: lotName ?? card.lotName, addedToCollection: true })
      patch(card.id, { addedToCollection: true, lotName: lotName ?? card.lotName })
    }
    setReviewOpen(false)
    setTab('collection')
    flash(lotName ? `Added lot ${lotName}` : 'Added to collection')
  }

  return (
    <div className={`mx-auto min-h-dvh max-w-lg ${tab === 'snap' || reviewOpen ? '' : 'pb-44'}`}>
      {tab === 'snap' && !reviewOpen ? (
        <ScanScreen
          settings={settings}
          cards={scanCards}
          slabMode={slabMode}
          fastMode={fastMode}
          onSlabMode={setSlabMode}
          onFastMode={setFastMode}
          backScanMode={backScanMode}
          onBackScanMode={setBackScanMode}
          onCapture={(frame) => void handleFiles([frame])}
          onFallback={() => fileRef.current?.click()}
          onClose={() => setTab('home')}
          onSearch={() => setSearchTarget('new')}
          onReview={() => setReviewOpen(true)}
          onEdit={(id) => setSearchTarget(id)}
          onRemove={removeQueueCard}
          onRetry={retryCard}
          backMode={backScanMode || scanCards.some((card) => card.awaitingBack)}
          onPickSet={(id, candidate) => void pickCandidate(id, candidate)}
          onConfirmBack={(id) => {
            patch(id, { awaitingBack: true, error: 'Scan the back to confirm this match.', stageLabel: 'Scan back to confirm' })
            setScanHint('Scan the back to confirm')
          }}
          onCondition={(id, condition: RawCondition) => {
            const current = queueRef.current.find((card) => card.id === id) ?? historyRef.current.find((card) => card.id === id)
            const identification = current?.analysis?.identification ?? current?.previewIdentification
            patch(id, { condition, holdingKind: 'raw' })
            if (current && identification) void repriceIdentity(id, identification, { ...current, condition, holdingKind: 'raw' })
          }}
          onGraded={(id) => patch(id, { holdingKind: 'psa10', holdingLabel: 'PSA 10' })}
          onQuantity={(id, quantity) => patch(id, { quantity })}
          onSolds={(id) => setPriceTarget({ cardId: id, grade: 'raw' })}
          onVariant={setVariantId}
          onEditSet={(id) => { setSetEditMode('set'); setSetEditId(id) }}
          onPricingDebug={() => setPricingDebugOpen(true)}
          lockedSetLabel={lockedSet?.label ?? null}
          onSetLock={() => setSetLockOpen(true)}
          onUnlockSet={() => {
            setLockedSet(null)
            localStorage.removeItem('slaborraw.setLock')
          }}
          hint={scanHint}
        />
      ) : null}
      {reviewOpen ? (
        <ReviewScans
          cards={scanCards}
          onBack={() => setReviewOpen(false)}
          onOpen={setSelectedId}
          onRemove={removeQueueCard}
          onQuantity={(id, quantity) => patch(id, { quantity })}
          onCreateLot={() => {
            const name = window.prompt('Lot name')?.trim()
            if (name) void commitScans(name)
          }}
          onAddToCollection={() => void commitScans(null)}
          onVariant={setVariantId}
          onEditSet={(id) => { setSetEditMode('set'); setSetEditId(id) }}
          onPickSet={(id, candidate) => void pickCandidate(id, candidate)}
          onConfirmBack={(id) => {
            setReviewOpen(false)
            patch(id, { awaitingBack: true, error: 'Scan the back to confirm this match.', stageLabel: 'Scan back to confirm' })
            setScanHint('Scan the back to confirm')
            setTab('snap')
          }}
        />
      ) : null}
      <ManualSearch
        open={Boolean(searchTarget)}
        title={searchTarget && searchTarget !== 'new' ? 'Correct this match' : 'Manual lookup'}
        passcode={passcode || ''}
        demoMode={demoMode}
        initial={manualSearchInitial(searchTarget, queue, history)}
        onClose={() => setSearchTarget(null)}
        onSubmit={lookupCard}
      />
      <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={(event) => { void handleFiles(event.target.files); event.target.value = '' }} />
      {tab === 'home' && !reviewOpen && !lookup ? (
        <HomeScreen
          passcode={passcode || ''}
          demoMode={demoMode}
          onScan={() => setTab('snap')}
          onOpenCard={(card) => void openSearchCard(card)}
          onOpenCert={(cert) => void openCert(cert)}
        />
      ) : null}
      {lookup && tab === 'home' && !reviewOpen ? (
        <CardLookupPage
          identification={lookup.identification}
          imageUrl={lookup.imageUrl}
          stockImage={lookup.stockImage}
          comps={lookup.comps}
          sales={lookup.sales}
          error={lookup.error}
          busy={lookup.busy}
          onBack={() => setLookup(null)}
          onAdd={() => void addLookupToCollection()}
          onVariant={() => setVariantId('lookup')}
        />
      ) : null}

      {tab !== 'snap' && tab !== 'home' && tab !== 'opportunities' && !reviewOpen ? (
      <header className="glass sticky top-0 z-30 border-b border-white/5 px-4 pb-3 safe-top">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-400">SlabOrRaw</p>
            <h1 className="text-xl font-semibold tracking-tight text-white">{tab === 'settings' ? 'Settings' : 'SlabOrRaw'}</h1>
          </div>
          <p className="text-sm text-slate-300">${settings.gradingFee} fee</p>
        </div>
      </header>
      ) : null}

      {tab !== 'snap' && tab !== 'home' && !reviewOpen ? (
      <main className="px-4 pt-4">
        {demoMode ? (
          <p className="mb-3 rounded-2xl bg-amber-400/10 px-3 py-2 text-sm text-amber-100">EXAMPLE DATA — sample cards, not live comps.</p>
        ) : null}

        {tab === 'opportunities' ? (
          <OpportunitiesScreen passcode={passcode || ''} demoMode={demoMode} />
        ) : null}

        {tab === 'collection' ? (
          <CollectionPanel
            cards={history}
            refreshing={refreshing}
            refreshDone={refreshDone}
            refreshTotal={refreshTotal}
            onOpen={setSelectedId}
            onRefresh={() => void refreshCollectionPrices()}
            onCancelRefresh={cancelRefresh}
            onRemove={removeCollectionCard}
            onExport={() => {
              void navigator.clipboard.writeText(psaExportLines(history).join('\n'))
              downloadText('slaborraw-collection.csv', queueToCsv(history, settings), 'text/csv')
              flash('Collection exported')
            }}
          />
        ) : null}

        {tab === 'settings' ? (
          <SettingsPanel
            settings={settings}
            syncKey={syncKey}
            ebayLabel={ebayLabel}
            onConnectEbay={() => void connectEbay()}
            onChange={setSettings}
            onSyncKey={(key) => {
              saveSyncKey(key)
              setSyncKey(key)
            }}
          />
        ) : null}

        {tab === 'queue' ? (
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
              onRetry={() => retryCard(card.id)}
              onSearch={() => setSearchTarget(card.id)}
              onRemove={() => removeQueueCard(card.id)}
            />
          ))}
          {!queue.length ? <p className="py-10 text-center text-sm text-slate-500">Snap a card to start the queue.</p> : null}
        </div>
        </>
        ) : null}
      </main>
      ) : null}

      {tab !== 'snap' && !reviewOpen ? (
      <nav className="glass fixed inset-x-0 bottom-0 z-30 border-t border-white/5 px-2 pt-2 safe-bottom">
        <div className="mx-auto grid max-w-lg grid-cols-5 gap-0.5">
          <TabButton active={tab === 'home'} label="Home" icon={<Home size={16} />} onClick={() => { setLookup(null); setTab('home') }} />
          <TabButton active={false} label="Scan" icon={<ScanLine size={16} />} onClick={() => setTab('snap')} />
          <TabButton active={tab === 'opportunities'} label="Deals" ariaLabel="Opportunities" icon={<Tag size={16} />} onClick={() => setTab('opportunities')} />
          <TabButton active={tab === 'collection'} label="Collection" icon={<Library size={16} />} onClick={() => setTab('collection')} />
          <TabButton active={tab === 'settings'} label="Settings" icon={<Settings2 size={16} />} onClick={() => setTab('settings')} />
        </div>
      </nav>
      ) : null}

      {toast ? (
        <div className="fixed bottom-24 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-full bg-white px-4 py-2 text-sm font-medium text-slate-950">
          <span>{toast}</span>
          {undo ? <button type="button" onClick={undoRemove} className="font-semibold text-emerald-700">Undo</button> : null}
        </div>
      ) : null}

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
            historyRef.current = historyRef.current.map((card) => (card.id === selected.id ? next : card))
            void putHistory({ id: next.id, updatedAt: Date.now(), deleted: false, card: next })
            void refreshOneCard(next.id)
          }}
          onVariant={() => selected && setVariantId(selected.id)}
          onRefreshPrice={() => selected && void refreshOneCard(selected.id)}
          refreshingPrice={Boolean(selected && refreshingId === selected.id)}
          onRemove={() => selected && (history.some((card) => card.id === selected.id) ? removeCollectionCard(selected.id) : removeQueueCard(selected.id))}
          onRetry={() => selected && retryCard(selected.id)}
          onSearch={() => selected && setSearchTarget(selected.id)}
          onEditSet={() => selected && (setSetEditMode('set'), setSetEditId(selected.id))}
          onPregrade={() => selected && void startPregrade(selected.id)}
          onListEbay={() => selected && setEbayCardId(selected.id)}
          pregrading={Boolean(selected?.pregradePending)}
        />
        <VariantPicker
          open={Boolean(variantId)}
          card={variantId === 'lookup' ? lookup?.identification ?? null : ((queue.find((card) => card.id === variantId) ?? history.find((card) => card.id === variantId))?.analysis?.identification ?? (queue.find((card) => card.id === variantId) ?? history.find((card) => card.id === variantId))?.previewIdentification ?? null)}
          variants={variantOptions}
          loading={variantLoading}
          onClose={() => setVariantId(null)}
          onPick={(variant, isAuto) => variantId === 'lookup' ? void applyLookupVariant(variant, isAuto) : variantId && void applyVariant(variantId, variant, isAuto)}
        />
        <PriceSheet
          card={priceIdentity}
          grade={priceTarget?.grade ?? null}
          onClose={() => setPriceTarget(null)}
          sales={priceCard?.soldSales ?? []}
          onCopied={() => flash('Search copied, paste it in')}
        />
        <SetEditSheet
          open={setLockOpen}
          passcode={passcode || ''}
          card={{ year: '', manufacturer: '', setName: '', cardNumber: '', playerOrPokemon: '', sportOrCategory: 'Football' } as CardIdentification}
          setOnly
          onClose={() => setSetLockOpen(false)}
          onConfirm={(next) => {
            const lock = {
              year: next.set.year,
              manufacturer: next.set.manufacturer,
              setName: next.set.setName,
              sport: next.set.sport,
              label: [next.set.year, next.set.manufacturer, next.set.setName, next.set.sport === 'Football' && !/football/i.test(next.set.setName) ? 'Football' : ''].filter(Boolean).join(' '),
            }
            setLockedSet(lock)
            localStorage.setItem('slaborraw.setLock', JSON.stringify(lock))
            setSetLockOpen(false)
          }}
        />
        <SetEditSheet
          open={Boolean(setEditId)}
          passcode={passcode || ''}
          card={(queue.find((card) => card.id === setEditId) ?? history.find((card) => card.id === setEditId))?.analysis?.identification ?? (queue.find((card) => card.id === setEditId) ?? history.find((card) => card.id === setEditId))?.previewIdentification ?? null}
          onClose={() => setSetEditId(null)}
          setOnly={setEditMode === 'set'}
          onConfirm={(next) => setEditId && void applyManualSet(setEditId, next)}
        />
        {pricingDebugOpen ? (
          <div className="fixed inset-0 z-50 flex items-end bg-black/60" onClick={() => setPricingDebugOpen(false)}>
            <div className="max-h-[70dvh] w-full overflow-y-auto rounded-t-[28px] bg-[#0f172a] px-4 pb-6 pt-4 text-xs text-slate-200 safe-bottom" onClick={(event) => event.stopPropagation()}>
              <div className="mb-2 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-white">Pricing debug</h2>
                <button type="button" onClick={() => setPricingDebugOpen(false)}>Close</button>
              </div>
              <PricingDebugBody />
            </div>
          </div>
        ) : null}
        <EbayListSheet
          card={[...queue, ...history].find((card) => card.id === ebayCardId) ?? null}
          passcode={passcode || ''}
          syncKey={syncKey}
          onClose={() => setEbayCardId(null)}
          onPublished={(listingId) => {
            setEbayCardId(null)
            flash(listingId ? `Listed on eBay ${listingId}` : 'Listed on eBay')
          }}
        />
      </Suspense>
    </div>
  )
}

function TabButton({ active, label, ariaLabel, icon, onClick }: { active: boolean; label: string; ariaLabel?: string; icon: ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel || label}
      className={`flex h-12 min-w-0 flex-col items-center justify-center gap-0.5 rounded-2xl px-0 text-[9px] font-semibold leading-none tracking-tight ${active ? 'bg-white text-slate-950' : 'text-slate-300'}`}
    >
      {icon}
      <span className="max-w-full px-0.5 text-center">{label}</span>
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

function manualSearchInitial(
  target: string | 'new' | null,
  queue: QueueCard[],
  history: QueueCard[],
): Partial<ManualLookupFields> | undefined {
  if (!target || target === 'new') return undefined
  const card = queue.find((item) => item.id === target) ?? history.find((item) => item.id === target)
  const id = card?.analysis?.identification ?? card?.previewIdentification
  if (!id) return undefined
  return {
    setQuery: [id.year, id.manufacturer, id.setName].filter(Boolean).join(' '),
    player: id.playerOrPokemon,
    cardNumber: id.cardNumber,
  }
}

function PricingDebugBody() {
  const [debug, setDebug] = useState<import('./lib/deviceSold').PricingDebug | null>(null)
  useEffect(() => {
    void import('./lib/deviceSold').then((mod) => setDebug(mod.readPricingDebug()))
  }, [])
  if (!debug) return <p>No device pricing run yet. The Worker fallback runs when the phone fetch fails or keeps no sales.</p>
  return (
    <div className="space-y-3">
      <p>Source: {debug.source}</p>
      <p>Checklist: {localStorage.getItem('slaborraw.parallelSource') || '—'}</p>
      {debug.grades.map((grade) => (
        <div key={grade.grade}>
          <p className="font-semibold text-white">{grade.grade}</p>
          <p className="break-all">{grade.url}</p>
          <p>HTTP {grade.status ?? '—'} · parsed {grade.parsed} · kept {grade.kept.length}{grade.error ? ` · ${grade.error}` : ''}</p>
          {grade.kept.map((sale) => <p key={sale.title}>kept: {sale.title} ${sale.price}</p>)}
          {grade.rejected.slice(0, 8).map((sale) => <p key={`${sale.title}-${sale.reason}`}>rejected: {sale.title} ({sale.reason})</p>)}
        </div>
      ))}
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
    condition: 'nm',
    lotName: null,
    addedToCollection: false,
    stockImage: false,
    pregrade: null,
    pregradePending: false,
    retakeGuidance: [],
  }
}

async function persist(queue: QueueCard[]) {
  const stored: StoredCard[] = []
  for (const card of queue) {
    const imageIds: string[] = []
    for (const [index, src] of card.images.entries()) {
      const id = `${card.id}-${index}`
      if (src.startsWith('http://') || src.startsWith('https://')) {
        imageIds.push(src)
        continue
      }
      if (src.startsWith('blob:') || src.startsWith('data:')) {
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
        if (id.startsWith('http://') || id.startsWith('https://')) {
          images.push(id)
          continue
        }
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
