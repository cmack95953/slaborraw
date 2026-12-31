import { useState } from 'react'
import { formatPsaEntryString, formatPsaManualFields } from '../lib/psaFormatter'
import { computeRoi, formatMoney } from '../lib/roi'
import { verifyLinks, type SaleGrade } from '../lib/searchLinks'
import { computeVerdict } from '../lib/verdict'
import { heldGradeLabel, priceForHolding } from '../lib/collection'
import { fullSetName } from '../lib/cardLabel'
import { updatedLabel } from '../lib/relativeTime'
import type { HoldingKind, QueueCard, RoiSettings } from '../types'
import { psaPriceNote } from '../lib/compNote'
import { PriceTile } from './PriceTile'
import { Sheet } from './Sheet'
import { TraitBadges } from './TraitBadges'
import { VerdictBadge } from './VerdictBadge'
import { PregradePanel } from './PregradePanel'
import { CardImage } from './CardImage'
import { PriceDetails } from './PriceDetails'

export function DetailSheet({
  card,
  settings,
  onClose,
  onNote,
  onPrice,
  onHolding,
  onRefreshPrice,
  refreshingPrice,
  onRemove,
  onVariant,
  onRetry,
  onSearch,
  onEditSet,
  onPregrade,
  onListEbay,
  pregrading,
}: {
  card: QueueCard | null
  settings: RoiSettings
  onClose: () => void
  onNote: (value: string) => void
  onPrice?: (grade: SaleGrade) => void
  onHolding?: (kind: HoldingKind, label: string) => void
  onRefreshPrice?: () => void
  refreshingPrice?: boolean
  onRemove?: () => void
  onVariant?: () => void
  onRetry?: () => void
  onSearch?: () => void
  onEditSet?: () => void
  onPregrade?: () => void
  onListEbay?: () => void
  pregrading?: boolean
}) {
  const analysis = card?.analysis ?? null
  const roi = analysis ? computeRoi(analysis, settings) : null
  const verdict = analysis && roi ? computeVerdict(analysis, roi, card?.pregrade, settings) : null
  const psa = analysis ? formatPsaEntryString(analysis.identification) : ''
  const manual = analysis ? formatPsaManualFields(analysis.identification) : null
  const links = analysis ? verifyLinks(analysis.identification) : null

  return (
    <Sheet open={Boolean(card)} title={card?.previewName || analysis?.identification.playerOrPokemon || 'Card'} onClose={onClose}>
      {card ? (
        <div className="mb-3 flex justify-center">
          <div className="relative h-52 w-[148px] overflow-hidden rounded-2xl bg-[#0f172a] ring-1 ring-white/10">
            <CardImage src={card.images[0]} />
            {card.stockImage && card.images[0] ? <span className="absolute left-2 top-2 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-semibold text-white">Stock image</span> : null}
          </div>
        </div>
      ) : null}
      {card ? (
        <div className="mb-3 rounded-2xl bg-[#0f172a] p-3">
          <p className="text-xs text-slate-400">Holding as</p>
          <select
            value={card.holdingKind ?? 'raw'}
            onChange={(event) => onHolding?.(event.target.value as HoldingKind, card.holdingLabel)}
            className="mt-1 h-11 w-full rounded-xl border border-white/10 bg-[#1e293b] px-3 text-sm text-white"
          >
            <option value="raw">Raw</option>
            <option value="psa10">PSA 10</option>
            <option value="psa9">PSA 9</option>
            <option value="psa8">PSA 8</option>
            <option value="other">Other graded</option>
          </select>
          {card.holdingKind === 'other' ? (
            <input
              defaultValue={card.holdingLabel}
              placeholder="BGS 9.5"
              onBlur={(event) => onHolding?.('other', event.target.value)}
              className="mt-2 h-11 w-full rounded-xl border border-white/10 bg-[#1e293b] px-3 text-sm text-white"
            />
          ) : null}
          <p className="mt-2 text-sm text-slate-300">
            Collection value {formatMoney(priceForHolding(card))} · {heldGradeLabel(card)}
            {card.quantity > 1 ? ` · qty ${card.quantity}` : ''}
          </p>
          <p className="mt-1 text-xs text-slate-500">{updatedLabel(card.priceUpdatedAt)}</p>
          {onRefreshPrice ? (
            <button
              type="button"
              onClick={onRefreshPrice}
              disabled={refreshingPrice}
              className="mt-3 h-11 w-full rounded-xl bg-emerald-400 text-sm font-semibold text-slate-950 disabled:opacity-50"
            >
              {refreshingPrice ? 'Refreshing price…' : 'Refresh price'}
            </button>
          ) : null}
        </div>
      ) : null}
      {analysis ? (
        <>
          <button type="button" onClick={onEditSet} className="mb-1 flex max-w-full items-center gap-1 text-left text-sm text-teal-200">
            <span className="truncate">{fullSetName(analysis.identification)}</span>
            <span aria-hidden="true" className="shrink-0 text-slate-400">›</span>
          </button>
          <p className="mb-2 text-sm text-slate-300">
            {analysis.identification.playerOrPokemon}
          </p>
          <p className="mb-2 text-left text-sm text-teal-200">
            #{analysis.identification.cardNumber || '—'} · {analysis.identification.officialParallel || 'Base'}
            <span className="ml-2 text-[10px] font-semibold text-amber-100">
              {analysis.identification.manualVerified ? 'Verified (manual)' : analysis.identification.setConfidence === 'high' ? 'Verified' : 'Unconfirmed'}
            </span>
          </p>
        </>
      ) : null}
      {analysis ? (
        onVariant ? (
        <button
          type="button"
          onClick={onVariant}
          aria-label="Change variant"
          className="mb-3 flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-teal-300/30 bg-teal-300/10 px-3 py-2 text-left text-sm text-teal-100"
        >
          <span className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="text-xs text-slate-400">Variant</span>
            <span className="font-semibold">
              {analysis.identification.officialParallel || analysis.identification.subsetInsert || 'Base'}
              {analysis.identification.printRun ? ` ${analysis.identification.printRun}` : ''}
              {analysis.identification.isAuto ? ' Auto' : ''}
            </span>
            <TraitBadges card={analysis.identification} />
          </span>
          <span className="shrink-0 text-xs font-semibold text-teal-200">Change ›</span>
        </button>
        ) : null
      ) : null}
      {analysis?.identification.decisionSteps ? (
        <div className="mb-3 rounded-2xl border border-white/10 bg-[#0f172a] px-3 py-2 text-xs text-slate-300">
          <div className="flex flex-wrap gap-x-3 gap-y-1">
            <span>{analysis.identification.decisionSteps.isBaseDesign ? 'Base design' : (analysis.identification.decisionSteps.insertOrSubset || 'Insert')}</span>
            {analysis.identification.decisionSteps.color ? <span>Color: {analysis.identification.decisionSteps.color}</span> : null}
            {analysis.identification.decisionSteps.refractorPattern ? <span>Pattern: {analysis.identification.decisionSteps.refractorPattern}</span> : null}
            {analysis.identification.decisionSteps.serialText ? <span>Serial: {analysis.identification.decisionSteps.serialText}</span> : null}
            {analysis.identification.decisionSteps.isAuto ? <span>Auto{analysis.identification.decisionSteps.autoStyle ? ` (${analysis.identification.decisionSteps.autoStyle})` : ''}</span> : null}
          </div>
        </div>
      ) : null}
      {analysis?.identification.slabbed ? (
        <p className="mb-3 rounded-2xl bg-white/5 px-3 py-2 text-sm text-slate-200">Already graded. Collection value is the held grade price.</p>
      ) : verdict ? (
        <div className="mb-3 space-y-2">
          <VerdictBadge kind={verdict.kind} label={verdict.label} />
          <p className="text-sm leading-5 text-slate-300">{verdict.reason}</p>
        </div>
      ) : card?.status === 'error' ? (
        <div className="mb-3 space-y-2">
          <p className="text-sm leading-5 text-rose-200">{card.error || 'Could not identify this card.'}</p>
          <div className="flex gap-2">
            {onRetry ? <button type="button" onClick={onRetry} className="h-11 flex-1 rounded-xl bg-white text-sm font-semibold text-slate-950">Retry</button> : null}
            {onSearch ? <button type="button" onClick={onSearch} className="h-11 flex-1 rounded-xl border border-white/15 text-sm font-semibold text-white">Search</button> : null}
          </div>
        </div>
      ) : (
        <p className="mb-3 text-sm text-slate-400">{card?.stageLabel || 'Research is still running.'}</p>
      )}
      {roi?.insuranceWarning ? (
        <p className="mb-3 rounded-2xl bg-rose-500/15 px-3 py-2 text-sm text-rose-200">{roi.insuranceWarningReason}</p>
      ) : null}
      {analysis ? (
        <div className="grid grid-cols-3 gap-2">
          <PriceTile large label="Raw" grade="raw" value={analysis.comps.raw.average} tag={analysis.comps.raw.sourceTag} onOpen={onPrice} />
          <PriceTile large label="PSA 9" grade="psa9" value={analysis.comps.psa9.average} note={psaPriceNote(analysis.comps.psa9, 'psa9')} tag={analysis.comps.psa9.sourceTag} onOpen={onPrice} />
          <PriceTile large label="PSA 10" grade="psa10" value={analysis.comps.psa10.average} note={psaPriceNote(analysis.comps.psa10, 'psa10')} tag={analysis.comps.psa10.sourceTag} onOpen={onPrice} />
        </div>
      ) : null}
      {analysis ? <PriceDetails /> : null}
      {roi && !analysis?.identification.slabbed ? (
        <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
          <div className="rounded-2xl bg-[#0f172a] p-3">Net 10<div className="font-semibold text-white">{formatMoney(roi.netPsa10)}</div></div>
          <div className="rounded-2xl bg-[#0f172a] p-3">Net 9<div className="font-semibold text-white">{formatMoney(roi.netPsa9)}</div></div>
        </div>
      ) : null}
      {analysis && !analysis.identification.slabbed && onPregrade ? (
        <PregradePanel pregrade={card?.pregrade ?? null} busy={Boolean(pregrading)} onRun={onPregrade} />
      ) : null}
      {analysis && onListEbay ? (
        <button type="button" onClick={onListEbay} className="mt-3 h-12 w-full rounded-2xl bg-teal-300 text-sm font-semibold text-slate-950">
          List on eBay
        </button>
      ) : null}
      {psa ? <CopyBlock label="PSA item entry" value={psa} /> : null}
      {manual ? (
        <div className="mt-3 space-y-2">
          <CopyRow label="Year" value={manual.year} />
          <CopyRow label="Brand/Set" value={manual.brandSet} />
          <CopyRow label="Card Number" value={manual.cardNumber} />
          <CopyRow label="Player/Variety" value={manual.playerVariety} />
          <CopyRow label="Serial Numbered To" value={manual.serialNumberedTo || '—'} />
        </div>
      ) : null}
      {links ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <a className="rounded-full bg-[#0f172a] px-3 py-1 text-xs text-emerald-300" href={links.ebayRaw} target="_blank" rel="noreferrer">eBay raw</a>
          <a className="rounded-full bg-[#0f172a] px-3 py-1 text-xs text-emerald-300" href={links.ebayPsa9} target="_blank" rel="noreferrer">eBay PSA 9</a>
          <a className="rounded-full bg-[#0f172a] px-3 py-1 text-xs text-emerald-300" href={links.ebayPsa10} target="_blank" rel="noreferrer">eBay PSA 10</a>
          <a className="rounded-full bg-[#0f172a] px-3 py-1 text-xs text-emerald-300" href={links.point130} target="_blank" rel="noreferrer">130point</a>
          <a className="rounded-full bg-[#0f172a] px-3 py-1 text-xs text-emerald-300" href={links.priceCharting} target="_blank" rel="noreferrer">PriceCharting</a>
        </div>
      ) : null}
      {analysis?.comps.marketNotes.length ? (
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-slate-300">
          {analysis.comps.marketNotes.map((note) => <li key={note}>{note}</li>)}
        </ul>
      ) : null}
      {onRemove ? (
        <button type="button" onClick={onRemove} className="mt-4 h-12 w-full rounded-2xl bg-rose-500/15 text-sm font-semibold text-rose-200">
          Remove from collection
        </button>
      ) : null}
      {card ? (
        <label className="mt-4 block text-sm text-slate-300">
          Note
          <textarea
            defaultValue={card.textOverride}
            onBlur={(event) => onNote(event.target.value)}
            className="mt-2 w-full rounded-2xl border border-white/10 bg-[#0f172a] px-3 py-2 text-white"
            rows={2}
          />
        </label>
      ) : null}
    </Sheet>
  )
}

function CopyBlock({ label, value }: { label: string; value: string }) {
  return (
    <div className="mt-3 rounded-2xl border border-white/10 p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium text-white">{label}</p>
        <CopyButton value={value} />
      </div>
      <p className="mt-2 text-sm text-emerald-200">{value}</p>
    </div>
  )
}

function CopyRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between rounded-2xl bg-[#0f172a] px-3 py-2">
      <div>
        <p className="text-[11px] text-slate-500">{label}</p>
        <p className="text-sm text-white">{value}</p>
      </div>
      <CopyButton value={value} />
    </div>
  )
}

function CopyButton({ value }: { value: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      className="rounded-full border border-white/10 px-2 py-1 text-xs text-slate-200"
      onClick={async () => {
        await navigator.clipboard.writeText(value)
        setCopied(true)
        window.setTimeout(() => setCopied(false), 1000)
      }}
    >
      {copied ? 'Copied' : 'Copy'}
    </button>
  )
}
