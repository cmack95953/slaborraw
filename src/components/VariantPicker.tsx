import { useEffect, useMemo, useState } from 'react'
import type { CardIdentification, CardVariant } from '../types'

export function variantLabel(card: CardIdentification | null | undefined): string {
  if (!card) return 'Variant'
  const parallel = card.officialParallel || card.subsetInsert || 'Base'
  const run = card.printRun ? ` ${card.printRun}` : ''
  const auto = card.isAuto && !/\bauto/i.test(parallel) ? ' Auto' : ''
  return `${parallel}${auto}${run}`.trim()
}

function sameVariant(card: CardIdentification, variant: CardVariant): boolean {
  return (variant.officialParallel || null) === (card.officialParallel || null) && (variant.printRun || null) === (card.printRun || null)
}

export function VariantPicker({
  open,
  card,
  variants,
  loading,
  onClose,
  onPick,
}: {
  open: boolean
  card: CardIdentification | null
  variants: CardVariant[]
  loading?: boolean
  onClose: () => void
  onPick: (variant: CardVariant, isAuto: boolean) => void
}) {
  const [query, setQuery] = useState('')
  const [otherOpen, setOtherOpen] = useState(false)
  const [otherName, setOtherName] = useState('')
  const [otherRun, setOtherRun] = useState('')

  useEffect(() => {
    if (!open) return
    setQuery('')
    setOtherOpen(false)
    setOtherName('')
    setOtherRun('')
  }, [open])

  const detected = useMemo<CardVariant | null>(() => {
    if (!card) return null
    return {
      label: variantLabel({ ...card, isAuto: false }),
      officialParallel: card.officialParallel,
      printRun: card.printRun,
      subsetInsert: card.subsetInsert,
    }
  }, [card])

  const list = useMemo(() => {
    const source = variants.length ? variants : card?.variants ?? []
    const needle = query.trim().toLowerCase()
    return source.filter((variant) => !needle || variant.label.toLowerCase().includes(needle) || (variant.officialParallel || '').toLowerCase().includes(needle) || (variant.printRun || '').includes(needle))
  }, [variants, card, query])

  if (!open || !card) return null

  return (
    <div className="fixed inset-0 z-[80] flex items-end bg-black/60" onClick={onClose}>
      <div className="flex max-h-[82dvh] w-full flex-col rounded-t-[28px] bg-[#0f172a] px-4 pb-6 pt-4 safe-bottom" onClick={(event) => event.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-semibold text-white">Variant</h2>
          <button type="button" onClick={onClose} className="text-sm text-slate-300">Close</button>
        </div>
        {detected ? (
          <button
            type="button"
            onClick={() => onPick(detected, Boolean(card.isAuto))}
            className="mb-3 flex w-full items-center justify-between rounded-2xl bg-teal-300 px-3 py-3 text-left text-sm font-semibold text-slate-950"
          >
            <span>{detected.label}</span>
            <span className="text-[10px] font-semibold uppercase tracking-wide">Detected</span>
          </button>
        ) : null}
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search variants"
          className="mb-3 h-11 w-full rounded-2xl border border-white/10 bg-[#1e293b] px-3 text-sm text-white"
        />
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {loading ? <p className="py-4 text-center text-sm text-slate-400">Loading parallels…</p> : null}
          <div className="flex flex-col gap-2">
            {list.map((variant) => (
              <button
                key={variant.label}
                type="button"
                onClick={() => onPick(variant, Boolean(card.isAuto))}
                className={`rounded-2xl px-3 py-3 text-left text-sm font-semibold ${sameVariant(card, variant) ? 'bg-white text-slate-950' : 'bg-white/10 text-white'}`}
              >
                {variant.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => {
              setOtherOpen(true)
              window.setTimeout(() => document.getElementById('other-variant-name')?.focus(), 30)
            }}
            className="mt-2 h-11 w-full rounded-2xl border border-white/15 text-sm font-semibold text-white"
          >
            Other…
          </button>
          {otherOpen ? (
            <div className="mt-2 space-y-2">
              <input
                id="other-variant-name"
                value={otherName}
                onChange={(event) => setOtherName(event.target.value)}
                placeholder="Variant name"
                className="h-11 w-full rounded-2xl border border-white/10 bg-[#1e293b] px-3 text-sm text-white"
              />
              <input
                value={otherRun}
                onChange={(event) => setOtherRun(event.target.value)}
                placeholder="Print run, e.g. /150"
                className="h-11 w-full rounded-2xl border border-white/10 bg-[#1e293b] px-3 text-sm text-white"
              />
              <button
                type="button"
                disabled={!otherName.trim()}
                onClick={() => {
                  const printRun = otherRun.trim() ? (otherRun.trim().startsWith('/') || otherRun.trim() === '1/1' ? otherRun.trim() : `/${otherRun.trim().replace(/^\//, '')}`) : null
                  const officialParallel = otherName.trim()
                  onPick({
                    label: [officialParallel, printRun].filter(Boolean).join(' '),
                    officialParallel,
                    printRun,
                    subsetInsert: card.subsetInsert,
                  }, Boolean(card.isAuto))
                }}
                className="h-11 w-full rounded-2xl bg-white text-sm font-semibold text-slate-950 disabled:opacity-40"
              >
                Use this variant
              </button>
            </div>
          ) : null}
        </div>
        <button
          type="button"
          onClick={() => onPick({
            label: variantLabel(card),
            officialParallel: card.officialParallel,
            printRun: card.printRun,
            subsetInsert: card.subsetInsert,
          }, !card.isAuto)}
          className={`mt-3 h-11 w-full shrink-0 rounded-2xl text-sm font-semibold ${card.isAuto ? 'bg-amber-300 text-slate-950' : 'border border-white/15 text-white'}`}
        >
          {card.isAuto ? 'Auto on' : 'Auto off'}
        </button>
      </div>
    </div>
  )
}
