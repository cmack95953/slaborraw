import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Flashlight, HelpCircle, Pencil, Search, X } from 'lucide-react'
import { cardsWithoutSales, gradePriceLoading, gradeSalePrice, marketPrice, priceSourceLabel } from '../lib/collection'
import { ebaySoldUrl, tightCardQuery } from '../lib/searchLinks'
import { CardPhoto } from './CardPhoto'
import { coverCrop, fitGuide } from '../lib/cardFrame'
import { cleanCardField, fullSetName, needsSetCheck, scanHeader } from '../lib/cardLabel'
import { captureVideoFrame, languageBadge, openRearCamera, setTorch, setZoom, shutterFeedback, stopCamera } from '../lib/liveCamera'
import { ensureCameraPermission } from '../lib/native'
import { computeRoi, formatMoney } from '../lib/roi'
import { computeVerdict } from '../lib/verdict'
import type { QueueCard, RawCondition, RoiSettings } from '../types'
import { TraitBadges } from './TraitBadges'

const SHORT_CONDITIONS: Array<{ value: RawCondition | 'graded'; label: string }> = [
  { value: 'nm', label: 'NM' },
  { value: 'lp', label: 'LP' },
  { value: 'mp', label: 'MP' },
  { value: 'hp', label: 'HP' },
  { value: 'dmg', label: 'DMG' },
  { value: 'graded', label: 'PSA' },
]

export function ScanScreen({
  cards,
  slabMode,
  fastMode,
  backScanMode,
  onSlabMode,
  onBackScanMode,
  onCapture,
  onFallback,
  onClose,
  onSearch,
  onReview,
  onEdit,
  onRemove,
  onCondition,
  onGraded,
  onQuantity,
  onSolds,
  onVariant,
  onRetry,
  backMode,
  onPickSet,
  onEditSet,
  onConfirmBack,
  onPricingDebug,
  lockedSetLabel,
  onSetLock,
  onUnlockSet,
  hint,
  settings,
}: {
  cards: QueueCard[]
  slabMode: boolean
  fastMode: boolean
  backScanMode?: boolean
  onSlabMode: (value: boolean) => void
  onFastMode: (value: boolean) => void
  onBackScanMode?: (value: boolean) => void
  onCapture: (frame: Blob) => void
  onFallback: () => void
  onClose: () => void
  onSearch: () => void
  onReview: () => void
  onEdit: (id: string) => void
  onRemove: (id: string) => void
  onCondition: (id: string, condition: RawCondition) => void
  onGraded: (id: string) => void
  onQuantity: (id: string, quantity: number) => void
  onSolds: (id: string) => void
  onVariant: (id: string) => void
  onRetry: (id: string) => void
  backMode: boolean
  onPickSet: (id: string, candidate: import('../types').SetCandidate) => void
  onEditSet: (id: string) => void
  onConfirmBack: (id: string) => void
  onPricingDebug?: () => void
  lockedSetLabel?: string | null
  onSetLock?: () => void
  onUnlockSet?: () => void
  hint?: string | null
  settings: RoiSettings
}) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const viewRef = useRef<HTMLDivElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const capturing = useRef(false)
  const touchX = useRef<number | null>(null)
  const newestId = useRef<string | null>(null)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [frameFlash, setFrameFlash] = useState(false)
  const [torch, setTorchOn] = useState(false)
  const [zoom, setZoomLevel] = useState(1)
  const [help, setHelp] = useState(false)
  const [index, setIndex] = useState(0)
  const [flight, setFlight] = useState<string | null>(null)
  const [guide, setGuide] = useState({ x: 0, y: 0, width: 0, height: 0 })

  useEffect(() => {
    let cancelled = false
    void ensureCameraPermission()
      .then(() => openRearCamera())
      .then(async (stream) => {
        if (cancelled) {
          stopCamera(stream)
          return
        }
        streamRef.current = stream
        const video = videoRef.current
        if (!video) return
        video.srcObject = stream
        await video.play()
        if (!cancelled) setReady(true)
      })
      .catch(() => {
        if (!cancelled) setError('Live camera unavailable')
      })
    return () => {
      cancelled = true
      stopCamera(streamRef.current)
      streamRef.current = null
    }
  }, [])

  useEffect(() => {
    const view = viewRef.current
    if (!view) return
    const update = () => {
      const rect = view.getBoundingClientRect()
      setGuide(fitGuide(rect.width, rect.height, slabMode))
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(view)
    return () => observer.disconnect()
  }, [slabMode])

  useEffect(() => {
    const newest = cards[0]?.id ?? null
    if (newest && newest !== newestId.current) {
      newestId.current = newest
      setIndex(0)
      return
    }
    setIndex((current) => Math.min(current, Math.max(0, cards.length - 1)))
  }, [cards])

  async function snap() {
    const video = videoRef.current
    if (!video || !ready || capturing.current) return
    capturing.current = true
    try {
      const view = viewRef.current?.getBoundingClientRect()
      const crop = view && guide.width
        ? coverCrop(video.videoWidth, video.videoHeight, view.width, view.height, guide)
        : undefined
      const frame = await captureVideoFrame(video, crop)
      const url = URL.createObjectURL(frame)
      setFrameFlash(true)
      setFlight(url)
      window.setTimeout(() => setFrameFlash(false), 140)
      window.setTimeout(() => {
        URL.revokeObjectURL(url)
        setFlight(null)
      }, 520)
      void shutterFeedback()
      onCapture(frame)
    } finally {
      capturing.current = false
    }
  }

  const total = cards.reduce((sum, card) => sum + (marketPrice(card) ?? 0) * card.quantity, 0)
  const withoutSales = cardsWithoutSales(cards)
  const toCheck = cards.filter((card) => needsSetCheck(card)).length
  const current = cards[index] ?? null

  return (
    <div className="fixed inset-0 z-40 flex h-[100dvh] flex-col overflow-hidden overscroll-none bg-[#0b1220] text-white">
      <div ref={viewRef} className="scan-camera" onClick={() => void snap()}>
        <video ref={videoRef} playsInline muted autoPlay />
        <div className="pointer-events-none absolute inset-0">
          <div
            className={`absolute rounded-[18px] border-[3px] ${frameFlash ? 'border-white' : 'border-emerald-400'} shadow-[0_0_0_999px_rgba(2,6,23,0.28)]`}
            style={{ left: guide.x, top: guide.y, width: guide.width, height: guide.height }}
          />
        </div>
        <p className="pointer-events-none absolute bottom-[4.6rem] left-1/2 max-w-[70%] -translate-x-1/2 rounded-full bg-black/70 px-3 py-1 text-center text-xs text-white">
          {hint || (backMode ? 'Scan the back for card # and set' : slabMode ? 'Fill the slab outline, then tap to scan' : 'Fill the card outline, then tap to scan')}
        </p>
        {flight ? <img src={flight} alt="" className="scan-flight pointer-events-none absolute left-1/2 top-[36%] h-28 w-20 rounded-xl object-cover" /> : null}
        <div className="absolute inset-x-0 top-0 flex items-center justify-between px-4 safe-top" onClick={(event) => event.stopPropagation()}>
          <button type="button" onClick={onClose} aria-label="Close scanner" className="flex h-11 w-11 items-center justify-center rounded-full bg-black/45">
            <X size={20} />
          </button>
          <button type="button" onClick={onSearch} aria-label="Manual lookup" className="flex h-11 w-11 items-center justify-center rounded-full bg-black/45">
            <Search size={18} />
          </button>
        </div>
        <div className="absolute inset-x-0 bottom-3 flex justify-center gap-2 px-3" onClick={(event) => event.stopPropagation()}>
          <Pill active={slabMode} label="Slab" onClick={() => onSlabMode(!slabMode)} />
          <Pill active={Boolean(lockedSetLabel)} label="Set" onClick={() => onSetLock?.()} />
          <Pill active={Boolean(backScanMode)} label="Back" onClick={() => onBackScanMode?.(!backScanMode)} />
          <Pill
            active={torch}
            label=""
            icon={<Flashlight size={14} />}
            onClick={() => {
              const next = !torch
              void setTorch(streamRef.current, next).then((ok) => setTorchOn(ok ? next : false))
            }}
          />
          <Pill
            active={zoom > 1}
            label={`${zoom}x`}
            onClick={() => {
              const next = zoom >= 2 ? 1 : 2
              void setZoom(streamRef.current, next).then(setZoomLevel)
            }}
          />
          <Pill active={help} label="" icon={<HelpCircle size={14} />} onClick={() => setHelp((value) => !value)} />
        </div>
        {lockedSetLabel ? (
          <div className="absolute left-1/2 top-16 z-10 flex -translate-x-1/2 items-center gap-1 rounded-full bg-black/70 px-3 py-1 text-[11px] font-semibold text-white" onClick={(event) => event.stopPropagation()}>
            <span className="max-w-[240px] truncate">Locked: {lockedSetLabel}</span>
            <button type="button" aria-label="Unlock set" onClick={onUnlockSet} className="px-1 text-slate-200">×</button>
          </div>
        ) : null}
        {help ? (
          <p className="absolute inset-x-6 top-20 rounded-2xl bg-black/70 p-3 text-sm text-slate-100" onClick={(event) => event.stopPropagation()}>
            Tap the card to scan and keep going. Results fill in below while pricing runs. Use search to correct a match.
          </p>
        ) : null}
      </div>

      <section className="flex max-h-[58dvh] shrink-0 flex-col overflow-hidden rounded-t-[28px] bg-[#0f172a] px-4 pt-3 safe-bottom">
        {error ? (
          <div className="mb-2 rounded-2xl bg-black/40 p-3 text-center text-sm">
            <p>{error}</p>
            <button type="button" onClick={onFallback} className="mt-2 h-10 w-full rounded-xl bg-teal-300 text-sm font-semibold text-slate-950">
              Use photo picker
            </button>
          </div>
        ) : null}
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => {
              const next = cards.findIndex((card) => needsSetCheck(card))
              if (next >= 0) setIndex(next)
            }}
            className="text-left text-lg font-semibold"
          >
            Total {formatMoney(total, 2)}{toCheck ? ` · ${toCheck} to check` : ''}{withoutSales ? ` · ${withoutSales} without sales` : ''}
          </button>
          <button
            type="button"
            disabled={!cards.length}
            onClick={onReview}
            className="h-10 rounded-full bg-teal-300 px-4 text-sm font-semibold text-slate-950 disabled:opacity-40"
          >
            Review {cards.length} →
          </button>
        </div>
        {!current ? (
          <p className="flex flex-1 items-center justify-center text-sm text-slate-400">Scan to begin</p>
        ) : (
          <div
            className="mt-2 min-h-0 overflow-y-auto overscroll-contain"
            onTouchStart={(event) => {
              touchX.current = event.changedTouches[0]?.clientX ?? null
            }}
            onTouchEnd={(event) => {
              const start = touchX.current
              const end = event.changedTouches[0]?.clientX
              touchX.current = null
              if (start == null || end == null) return
              if (end - start > 40) setIndex((value) => Math.max(0, value - 1))
              if (start - end > 40) setIndex((value) => Math.min(cards.length - 1, value + 1))
            }}
          >
            <ScanResult
              card={current}
              fastMode={fastMode}
              onEdit={() => onEdit(current.id)}
              onRemove={() => onRemove(current.id)}
              onRetry={() => onRetry(current.id)}
              onPickSet={(candidate) => onPickSet(current.id, candidate)}
              onEditSet={() => onEditSet(current.id)}
              onConfirmBack={() => onConfirmBack(current.id)}
              onPricingDebug={onPricingDebug}
              onCondition={(condition) => onCondition(current.id, condition)}
              onGraded={() => onGraded(current.id)}
              onQuantity={(quantity) => onQuantity(current.id, quantity)}
              onSolds={() => onSolds(current.id)}
              onVariant={() => onVariant(current.id)}
              settings={settings}
            />
            <div className="mt-2 flex justify-center gap-1">
              {cards.map((card, cardIndex) => (
                <button
                  key={card.id}
                  type="button"
                  aria-label={`Scan ${cardIndex + 1}`}
                  onClick={() => setIndex(cardIndex)}
                  className={`h-1.5 w-1.5 rounded-full ${cardIndex === index ? 'bg-teal-300' : 'bg-white/25'}`}
                />
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  )
}

function ScanResult({
  card,
  fastMode,
  onEdit,
  onRemove,
  onCondition,
  onGraded,
  onQuantity,
  onSolds,
  onVariant,
  onRetry,
  onPickSet,
  onEditSet,
  onConfirmBack,
  onPricingDebug,
  settings,
}: {
  card: QueueCard
  fastMode: boolean
  onEdit: () => void
  onRemove: () => void
  onRetry: () => void
  onPickSet: (candidate: import('../types').SetCandidate) => void
  onEditSet: () => void
  onConfirmBack: () => void
  onPricingDebug?: () => void
  onCondition: (condition: RawCondition) => void
  onGraded: () => void
  onQuantity: (quantity: number) => void
  onSolds: () => void
  onVariant: () => void
  settings: RoiSettings
}) {
  const id = card.analysis?.identification ?? card.previewIdentification
  const pending = !id && (card.status === 'queued' || card.status === 'analyzing')
  const [timedOut, setTimedOut] = useState(false)
  useEffect(() => {
    if (!pending) {
      setTimedOut(false)
      return
    }
    const wait = Math.max(0, 25_000 - (Date.now() - card.createdAt))
    const timer = window.setTimeout(() => setTimedOut(true), wait)
    return () => window.clearTimeout(timer)
  }, [pending, card.createdAt, card.id])
  if (pending && timedOut) {
    return (
      <div className="flex gap-3">
        <div className="relative h-[88px] w-[62px] shrink-0 overflow-hidden rounded-xl bg-[#1e293b]">
          {card.images[0] ? <img src={card.images[0]} alt="" className="h-full w-full object-cover" /> : null}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-rose-200">Scan timed out</p>
          <p className="mt-1 text-xs leading-4 text-slate-300">This card did not finish identifying. Retry or remove it.</p>
          <div className="mt-2 flex gap-2">
            <button type="button" onClick={onRetry} className="h-9 rounded-full bg-white px-3 text-xs font-semibold text-slate-950">Retry</button>
            <button type="button" onClick={onRemove} className="h-9 rounded-full bg-rose-500/20 px-3 text-xs font-semibold text-rose-100">Remove</button>
          </div>
        </div>
      </div>
    )
  }
  if (pending) {
    return (
      <div className="flex gap-3">
        <div className="skeleton h-[88px] w-[62px] rounded-xl" />
        <div className="flex-1 space-y-2 pt-1">
          <div className="skeleton h-3 w-2/3 rounded" />
          <div className="skeleton h-4 w-1/2 rounded" />
          <div className="skeleton h-3 w-1/3 rounded" />
        </div>
        <button type="button" onClick={onRemove} aria-label="Remove scan" className="h-9 w-9 shrink-0 rounded-full bg-white/5 text-slate-200">×</button>
      </div>
    )
  }

  if (card.awaitingBack) {
    return (
      <div className="flex gap-3">
        <div className="relative h-[88px] w-[62px] shrink-0 overflow-hidden rounded-xl bg-[#1e293b]">
          {card.images[0] ? <img src={card.images[0]} alt="" className="h-full w-full object-cover" /> : null}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-white">{card.pregradePending ? 'Scan the back for the pre-grade' : 'Scan the back to confirm'}</p>
          <p className="mt-1 text-xs leading-4 text-slate-300">{card.error || 'The next photo will be used as the back of this card.'}</p>
          <div className="mt-2 flex gap-2">
            <button type="button" onClick={onEdit} className="h-9 rounded-full border border-white/15 px-3 text-xs font-semibold">Search</button>
            <button type="button" onClick={onRemove} className="h-9 rounded-full bg-rose-500/20 px-3 text-xs font-semibold text-rose-100">Remove</button>
          </div>
        </div>
      </div>
    )
  }

  if (card.previewIdentification?.candidateSets?.length && card.previewIdentification.setConfidence !== 'high' && !card.analysis) {
    const cands = card.previewIdentification.candidateSets
    const top = cands[0]!
    const slabTag = card.previewIdentification.slabbed && card.previewIdentification.grader
      ? `${card.previewIdentification.grader} ${card.previewIdentification.grade ?? ''}`.trim()
      : null
    return (
      <div className="space-y-2">
        <div className="flex items-start gap-2.5">
          <div className="relative h-[78px] w-[56px] shrink-0 overflow-hidden rounded-xl bg-[#1e293b]">
            {card.images[0] ? <img src={card.images[0]} alt="" className="h-full w-full object-cover" /> : null}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <p className="truncate text-sm font-semibold text-white">{top.player || cleanCardField(card.previewIdentification.playerOrPokemon) || 'Pick exact card'}</p>
              <button type="button" onClick={onRemove} aria-label="Delete scan" className="shrink-0 text-slate-400"><X size={16} /></button>
            </div>
            <p className="truncate text-xs text-teal-200">
              {top.setName}{top.cardNumber ? ` · #${top.cardNumber}` : ''}{top.officialParallel ? ` · ${top.officialParallel}` : ' · Base'}
              {slabTag ? ` · ${slabTag}` : ''}
            </p>
            <div className="mt-2 flex gap-2">
              <button type="button" onClick={() => onPickSet(top)} className="h-8 flex-1 rounded-full bg-teal-300 px-3 text-xs font-bold text-slate-950">
                Confirm & Price
              </button>
              <button type="button" onClick={onEditSet} className="h-8 rounded-full border border-white/15 px-3 text-xs font-semibold text-white">
                Change
              </button>
            </div>
          </div>
        </div>
        {cands.length > 1 ? (
          <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
            {cands.slice(0, 6).map((candidate) => (
              <button
                key={candidate.cardId || candidate.label}
                type="button"
                onClick={() => onPickSet(candidate)}
                className="flex w-[168px] shrink-0 items-center gap-2 rounded-xl border border-white/10 bg-white/5 p-1.5 text-left active:bg-white/15"
              >
                <div className="h-11 w-8 shrink-0 overflow-hidden rounded-md bg-[#1e293b]">
                  {candidate.imageUrl ? <img src={candidate.imageUrl} alt="" className="h-full w-full object-cover" /> : null}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[11px] font-semibold text-white">{candidate.player || candidate.label}</p>
                  <p className="truncate text-[10px] text-slate-300">{candidate.setName}{candidate.cardNumber ? ` #${candidate.cardNumber}` : ''}</p>
                  <p className="truncate text-[10px] font-semibold text-teal-200">{candidate.officialParallel || 'Base'}</p>
                </div>
              </button>
            ))}
          </div>
        ) : null}
      </div>
    )
  }

  if (card.status === 'error') {
    const failedId = card.analysis?.identification ?? card.previewIdentification
    return (
      <div className="flex gap-3">
        <div className="relative h-[88px] w-[62px] shrink-0 overflow-hidden rounded-xl bg-[#1e293b]">
          {card.images[0] ? <img src={card.images[0]} alt="" className="h-full w-full object-cover" /> : null}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-rose-200">{failedId ? cleanCardField(failedId.playerOrPokemon) || 'Pricing failed' : 'Could not identify this card'}</p>
          {failedId ? <p className="mt-1 text-xs text-teal-200">{scanHeader(failedId)}{failedId.manualVerified ? ' · Verified (manual)' : ''}</p> : null}
          <p className="mt-1 text-xs leading-4 text-slate-300">{card.error || 'No set or card number was found.'}</p>
          <div className="mt-2 flex gap-2">
            <button type="button" onClick={onRetry} className="h-9 rounded-full bg-white px-3 text-xs font-semibold text-slate-950">Retry</button>
            <button type="button" onClick={onEdit} className="h-9 rounded-full border border-white/15 px-3 text-xs font-semibold">Search</button>
            <button type="button" onClick={onRemove} className="h-9 rounded-full bg-rose-500/20 px-3 text-xs font-semibold text-rose-100">Remove</button>
          </div>
        </div>
      </div>
    )
  }

  const header = id ? scanHeader(id) : card.stageLabel || 'Looking up card'
  const name = cleanCardField(id?.playerOrPokemon) || cleanCardField(card.previewName) || (fastMode ? 'Identified' : 'Pricing')
  return (
    <div>
      <div className="flex gap-3">
        <div className="w-[62px] shrink-0">
          <div className="relative h-[88px] w-[62px] overflow-hidden rounded-xl bg-[#1e293b]">
            <CardPhoto src={card.images[0]} />
            {card.stockImage && card.images[0] && !card.images[0].startsWith('blob:') && !card.images[0].startsWith('data:') ? <span className="absolute inset-x-0 top-0 bg-black/70 px-0.5 text-center text-[8px] font-semibold leading-3 text-slate-100">Stock image</span> : null}
            <span className="absolute bottom-1 left-1 rounded bg-black/70 px-1 text-[10px] font-semibold">{languageBadge(id?.language)}</span>
          </div>
          <select
            aria-label="Condition"
            value={card.holdingKind === 'raw' ? card.condition : 'graded'}
            onChange={(event) => {
              if (event.target.value === 'graded') onGraded()
              else onCondition(event.target.value as RawCondition)
            }}
            className="mt-1 h-6 w-[62px] rounded-md border border-white/10 bg-[#1e293b] px-0.5 text-[10px]"
          >
            {SHORT_CONDITIONS.map((item) => (
              <option key={item.value} value={item.value}>{item.label}</option>
            ))}
          </select>
          <div className="mt-1 flex w-[62px] items-center justify-between">
            <button type="button" aria-label="Decrease quantity" onClick={() => onQuantity(Math.max(1, card.quantity - 1))} className="h-6 w-5 rounded-md bg-white/5 text-xs">−</button>
            <span className="text-[11px]">{card.quantity}</span>
            <button type="button" aria-label="Increase quantity" onClick={() => onQuantity(card.quantity + 1)} className="h-6 w-5 rounded-md bg-white/5 text-xs">+</button>
          </div>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <button type="button" onClick={onEditSet} className="flex max-w-full items-center gap-1 text-left text-[11px] leading-4 text-teal-200">
                <span className="min-w-0 truncate">{fullSetName(id) || 'Set'}</span>
                <span aria-hidden="true" className="shrink-0 text-slate-400">›</span>
              </button>
              <div className="mt-0.5 flex items-center gap-2">
                <p className="truncate text-sm font-semibold">{name}</p>
                <TraitBadges card={id} />
              </div>
              <p className="mt-0.5 truncate text-xs leading-4 text-teal-200">{header}</p>
              <button type="button" onClick={onVariant} className="mt-0.5 text-[11px] font-semibold text-slate-300">Variant</button>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {needsSetCheck(card) ? (
                <span className="rounded-full bg-amber-300/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200">Check set</span>
              ) : null}
              <button type="button" onClick={onEdit} aria-label="Correct match" className="text-slate-300"><Pencil size={14} /></button>
              <button type="button" onClick={onRemove} aria-label="Delete scan" className="text-slate-300"><X size={16} /></button>
            </div>
          </div>
        </div>
      </div>
      <div
        className="mt-2 grid grid-cols-3 gap-1.5"
        onPointerDown={() => {
          const timer = window.setTimeout(() => onPricingDebug?.(), 550)
          const clear = () => window.clearTimeout(timer)
          window.addEventListener('pointerup', clear, { once: true })
          window.addEventListener('pointercancel', clear, { once: true })
        }}
      >
        {([
          ['raw', 'Raw'],
          ['psa9', 'PSA 9'],
          ['psa10', 'PSA 10'],
        ] as const).map(([grade, label]) => {
          const loading = gradePriceLoading(card, grade)
          const value = gradeSalePrice(card, grade)
          return (
            <button key={grade} type="button" onClick={onSolds} className="rounded-xl bg-white/5 px-2 py-1.5 text-center">
              <span className="block text-[10px] leading-3 text-slate-400">{label}</span>
              {loading ? (
                <span className="mx-auto mt-1 block h-3.5 w-3.5 animate-spin rounded-full border-2 border-teal-200 border-t-transparent" />
              ) : (
                <span className="mt-0.5 block whitespace-nowrap text-sm font-semibold leading-4 text-teal-200">{value == null ? '—' : formatMoney(value, 2)}</span>
              )}
            </button>
          )
        })}
      </div>
      {!card.pricePending && card.analysis ? (() => {
        const roi = computeRoi(card.analysis, settings)
        const verdict = computeVerdict(card.analysis, roi, card.pregrade, settings)
        const tone = verdict.kind === 'GRADE'
          ? 'bg-emerald-400/20 text-emerald-200 border-emerald-400/30'
          : verdict.kind === 'BORDERLINE'
            ? 'bg-amber-400/20 text-amber-200 border-amber-400/30'
            : 'bg-slate-400/15 text-slate-200 border-white/10'
        const fmt = (n: number | null) => n == null ? null : (n >= 0 ? `+${Math.round(n)}` : `-${Math.abs(Math.round(n))}`)
        const n10 = fmt(roi.netPsa10)
        const n9 = fmt(roi.netPsa9)
        return (
          <div className={`mt-1.5 flex items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-[11px] ${tone}`}>
            <span className="font-bold">{verdict.label}</span>
            <span className="truncate text-right opacity-90">
              {n10 ? `PSA 10 ${n10}` : ''}{n10 && n9 ? ' · ' : ''}{n9 ? `PSA 9 ${n9}` : ''}
            </span>
          </div>
        )
      })() : null}
      {!card.pricePending && marketPrice(card) == null && !gradePriceLoading(card, 'raw') ? (
        <a href={id ? ebaySoldUrl(tightCardQuery(id)) : 'https://www.ebay.com/sch/i.html?LH_Sold=1'} target="_blank" rel="noopener noreferrer" className="mt-1 block text-[11px] text-teal-200">No sales found</a>
      ) : !card.pricePending ? (
        <button type="button" onClick={onSolds} className="mt-1 block whitespace-nowrap text-left text-[11px] leading-4 text-slate-400">{priceSourceLabel(card)} · Recent Solds</button>
      ) : null}
        {needsSetCheck(card) && id?.candidateSets?.length ? (
          <div className="mt-2 rounded-2xl border border-amber-300/25 bg-amber-300/10 p-2">
            <p className="text-[11px] font-medium text-amber-100">
              {id.decisionSteps?.setQuestion || 'Which set is this?'}
            </p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {id.candidateSets.slice(0, 3).map((candidate) => (
                <button key={candidate.label} type="button" onClick={() => onPickSet(candidate)} className="rounded-full bg-amber-300 px-2.5 py-1 text-[11px] font-semibold text-slate-950">
                  {candidate.label}
                </button>
              ))}
            </div>
          </div>
        ) : null}
        {needsSetCheck(card) && card.images.length < 2 ? (
          <button type="button" onClick={onConfirmBack} className="mt-2 h-8 rounded-full border border-white/15 px-3 text-[11px] font-semibold text-slate-200">
            Scan back to confirm
          </button>
        ) : null}
    </div>
  )
}

function Pill({ active, label, icon, onClick }: { active: boolean; label: string; icon?: ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={label || (icon ? 'Scanner control' : undefined)}
      onClick={onClick}
      className={`flex h-9 items-center gap-1 rounded-full px-3 text-xs font-semibold ${active ? 'bg-teal-300 text-slate-950' : 'bg-black/55 text-white'}`}
    >
      {icon}
      {label}
    </button>
  )
}
