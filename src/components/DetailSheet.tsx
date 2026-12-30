import { useState } from 'react'
import { formatPsaEntryString, formatPsaManualFields } from '../lib/psaFormatter'
import { computeRoi, formatMoney } from '../lib/roi'
import { verifyLinks } from '../lib/searchLinks'
import { computeVerdict } from '../lib/verdict'
import type { QueueCard, RoiSettings } from '../types'
import { Sheet } from './Sheet'
import { VerdictBadge } from './VerdictBadge'

export function DetailSheet({
  card,
  settings,
  onClose,
  onNote,
}: {
  card: QueueCard | null
  settings: RoiSettings
  onClose: () => void
  onNote: (value: string) => void
}) {
  const analysis = card?.analysis ?? null
  const roi = analysis ? computeRoi(analysis, settings) : null
  const verdict = analysis && roi ? computeVerdict(analysis, roi) : null
  const psa = analysis ? formatPsaEntryString(analysis.identification) : ''
  const manual = analysis ? formatPsaManualFields(analysis.identification) : null
  const links = analysis ? verifyLinks(analysis.identification) : null

  return (
    <Sheet open={Boolean(card)} title={card?.previewName || analysis?.identification.playerOrPokemon || 'Card'} onClose={onClose}>
      {card?.images[0] ? (
        <div className="mb-3 flex justify-center">
          <img src={card.images[0]} alt="" className="h-52 w-[148px] rounded-2xl object-cover ring-1 ring-white/10" />
        </div>
      ) : null}
      {verdict ? (
        <div className="mb-3 space-y-2">
          <VerdictBadge kind={verdict.kind} label={verdict.label} />
          <p className="text-sm leading-5 text-slate-300">{verdict.reason}</p>
        </div>
      ) : (
        <p className="mb-3 text-sm text-slate-400">{card?.stageLabel || 'Research is still running.'}</p>
      )}
      {roi?.insuranceWarning ? (
        <p className="mb-3 rounded-2xl bg-rose-500/15 px-3 py-2 text-sm text-rose-200">{roi.insuranceWarningReason}</p>
      ) : null}
      {analysis ? (
        <div className="grid grid-cols-3 gap-2">
          <Price label="Raw" value={analysis.comps.raw.average} tag={analysis.comps.raw.sourceTag} />
          <Price label="PSA 9" value={analysis.comps.psa9.average} tag={analysis.comps.psa9.sourceTag} />
          <Price label="PSA 10" value={analysis.comps.psa10.average} tag={analysis.comps.psa10.sourceTag} />
        </div>
      ) : null}
      {roi ? (
        <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
          <div className="rounded-2xl bg-[#0f172a] p-3">Net 10<div className="font-semibold text-white">{formatMoney(roi.netPsa10)}</div></div>
          <div className="rounded-2xl bg-[#0f172a] p-3">Net 9<div className="font-semibold text-white">{formatMoney(roi.netPsa9)}</div></div>
        </div>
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

function Price({ label, value, tag }: { label: string; value: number | null; tag: string }) {
  return (
    <div className="rounded-2xl bg-[#0f172a] p-3">
      <p className="text-[11px] text-slate-400">{label}</p>
      <p className="text-lg font-semibold text-white">{formatMoney(value)}</p>
      <p className="text-[10px] text-slate-500">{tag === 'exact' ? 'Exact' : 'Estimated'}</p>
    </div>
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
