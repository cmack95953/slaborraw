import { useState } from 'react'
import { formatPsaEntryString, formatPsaManualFields } from '../lib/psaFormatter'
import { computeRoi, formatMoney } from '../lib/roi'
import { verifyLinks } from '../lib/searchLinks'
import { computeVerdict } from '../lib/verdict'
import type { QueueCard, RoiSettings } from '../types'
import { VerdictBadge } from './VerdictBadge'

interface Props {
  card: QueueCard
  settings: RoiSettings
  onClose: () => void
  onOverride: (value: string) => void
  onReanalyze: () => void
}

export function CardDetail({ card, settings, onClose, onOverride, onReanalyze }: Props) {
  const analysis = card.analysis
  const roi = analysis ? computeRoi(analysis, settings) : null
  const verdict = analysis && roi ? computeVerdict(analysis, roi) : null
  const psa = analysis ? formatPsaEntryString(analysis.identification) : ''
  const manual = analysis ? formatPsaManualFields(analysis.identification) : null
  const links = analysis ? verifyLinks(analysis.identification) : null

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-6">
      <div className="max-h-[92dvh] w-full max-w-3xl overflow-y-auto rounded-t-3xl border border-slate-700 bg-[#1e293b] p-4 shadow-2xl sm:rounded-3xl sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            {card.example ? (
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-300">Example data</p>
            ) : null}
            <h2 className="font-display text-2xl text-white">
              {analysis ? analysis.identification.playerOrPokemon : 'Card detail'}
            </h2>
            {analysis ? (
              <p className="mt-1 text-sm text-slate-400">
                {analysis.identification.year} {analysis.identification.manufacturer} {analysis.identification.setName}
                {analysis.identification.cardNumber ? ` #${analysis.identification.cardNumber}` : ''}
              </p>
            ) : null}
          </div>
          <button type="button" onClick={onClose} className="rounded-lg px-3 py-1 text-sm text-slate-300 hover:bg-slate-800">
            Close
          </button>
        </div>

        {card.images.length ? (
          <div className="mt-4 flex gap-2 overflow-x-auto">
            {card.images.map((src) => (
              <img key={src.slice(0, 40)} src={src} alt="" className="h-40 rounded-xl object-cover ring-1 ring-slate-600" />
            ))}
          </div>
        ) : null}

        {verdict && roi ? (
          <div className="mt-4 rounded-2xl bg-[#0f172a] p-4">
            <div className="flex flex-wrap items-center gap-2">
              <VerdictBadge kind={verdict.kind} label={verdict.label} />
              <p className="text-sm text-slate-300">{verdict.reason}</p>
            </div>
            {roi.insuranceWarning ? (
              <p className="mt-3 rounded-xl bg-rose-500/15 px-3 py-2 text-sm text-rose-200 ring-1 ring-rose-400/30">
                Insurance warning: {roi.insuranceWarningReason}
              </p>
            ) : null}
          </div>
        ) : null}

        {analysis ? (
          <>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <PriceTile label="Raw" price={analysis.comps.raw} />
              <PriceTile label="PSA 9" price={analysis.comps.psa9} />
              <PriceTile label="PSA 10" price={analysis.comps.psa10} />
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <Stat label="Net if PSA 10" value={formatMoney(roi?.netPsa10, 0)} />
              <Stat label="Net if PSA 9" value={formatMoney(roi?.netPsa9, 0)} />
              <Stat label="Declared value" value={formatMoney(roi?.declaredValue)} />
              <Stat
                label="Suggested PSA tier"
                value={roi ? `${roi.recommendedTier.name} · max $${roi.recommendedTier.maxDeclaredValue}` : '—'}
              />
            </div>

            <CopyBlock label="PSA item entry" value={psa} />

            {manual ? (
              <div className="mt-4 rounded-2xl border border-slate-700 p-4">
                <h3 className="text-sm font-semibold text-white">Manual entry fallback</h3>
                <div className="mt-3 space-y-2">
                  <CopyRow label="Year" value={manual.year} />
                  <CopyRow label="Brand/Set" value={manual.brandSet} />
                  <CopyRow label="Card Number" value={manual.cardNumber} />
                  <CopyRow label="Player/Variety" value={manual.playerVariety} />
                  <CopyRow label="Serial Numbered To" value={manual.serialNumberedTo || '—'} />
                </div>
              </div>
            ) : null}

            <div className="mt-4 rounded-2xl border border-slate-700 p-4">
              <h3 className="text-sm font-semibold text-white">Verify comps</h3>
              {links ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  <LinkChip href={links.ebayRaw} label="eBay sold raw" />
                  <LinkChip href={links.ebayPsa9} label="eBay sold PSA 9" />
                  <LinkChip href={links.ebayPsa10} label="eBay sold PSA 10" />
                  <LinkChip href={links.point130} label="130point" />
                  <LinkChip href={links.priceCharting} label="PriceCharting" />
                </div>
              ) : null}
              {analysis.comps.sourceUrls.length ? (
                <ul className="mt-3 space-y-1 text-xs text-slate-400">
                  {analysis.comps.sourceUrls.map((url) => (
                    <li key={url}>
                      <a href={url} target="_blank" rel="noreferrer" className="break-all text-emerald-300 hover:underline">
                        {url}
                      </a>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>

            {analysis.comps.marketNotes.length ? (
              <div className="mt-4 rounded-2xl border border-slate-700 p-4">
                <h3 className="text-sm font-semibold text-white">Market notes</h3>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-300">
                  {analysis.comps.marketNotes.map((note) => (
                    <li key={note}>{note}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            {analysis.identification.alternatives.length ? (
              <p className="mt-3 text-sm text-amber-200">
                Identification confidence {analysis.identification.confidence}. Alternatives:{' '}
                {analysis.identification.alternatives.join('; ')}
              </p>
            ) : (
              <p className="mt-3 text-xs text-slate-500">
                Identification confidence: {analysis.identification.confidence}. Comp confidence:{' '}
                {analysis.comps.confidence}.
              </p>
            )}
          </>
        ) : (
          <p className="mt-4 text-sm text-slate-300">{card.error || 'This card has not been analyzed yet.'}</p>
        )}

        <label className="mt-4 block text-sm font-medium text-slate-200">
          Text override for this card
          <textarea
            defaultValue={card.textOverride}
            onBlur={(event) => onOverride(event.target.value)}
            rows={2}
            className="mt-2 w-full rounded-xl border border-slate-600 bg-[#0f172a] px-3 py-2 text-sm text-white"
          />
        </label>
        {!card.example ? (
          <button
            type="button"
            onClick={onReanalyze}
            className="mt-3 rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950"
          >
            Re-analyze with live search
          </button>
        ) : null}
      </div>
    </div>
  )
}

function PriceTile({
  label,
  price,
}: {
  label: string
  price: { average: number | null; saleCount: number; sourceTag: 'exact' | 'estimated'; estimationMethod: string | null }
}) {
  return (
    <div className="rounded-2xl bg-[#0f172a] p-3">
      <p className="text-xs uppercase tracking-wide text-slate-400">{label}</p>
      <p className="mt-1 text-xl font-semibold text-white">{formatMoney(price.average)}</p>
      <p className="mt-1 text-[11px] text-slate-400">
        {price.saleCount} sales · {price.sourceTag === 'exact' ? 'Exact Sold Comps' : 'Estimated from Adjacent Comps'}
      </p>
      {price.estimationMethod ? <p className="mt-1 text-[11px] leading-4 text-slate-500">{price.estimationMethod}</p> : null}
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-slate-700 px-3 py-2">
      <p className="text-xs text-slate-400">{label}</p>
      <p className="text-sm font-semibold text-white">{value}</p>
    </div>
  )
}

function CopyBlock({ label, value }: { label: string; value: string }) {
  return (
    <div className="mt-4 rounded-2xl border border-slate-700 p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-white">{label}</h3>
        <CopyButton value={value} />
      </div>
      <p className="mt-2 break-words font-mono text-sm text-emerald-200">{value}</p>
    </div>
  )
}

function CopyRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl bg-[#0f172a] px-3 py-2">
      <div>
        <p className="text-[11px] uppercase tracking-wide text-slate-500">{label}</p>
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
      onClick={async () => {
        await navigator.clipboard.writeText(value)
        setCopied(true)
        window.setTimeout(() => setCopied(false), 1200)
      }}
      className="rounded-lg border border-slate-600 px-2 py-1 text-xs text-slate-200"
    >
      {copied ? 'Copied' : 'Copy'}
    </button>
  )
}

function LinkChip({ href, label }: { href: string; label: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="rounded-full bg-slate-800 px-3 py-1 text-xs font-medium text-emerald-200 ring-1 ring-slate-600 hover:ring-emerald-400"
    >
      {label}
    </a>
  )
}
