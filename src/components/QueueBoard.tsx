import { formatPsaEntryString } from '../lib/psaFormatter'
import { computeRoi, formatMoney } from '../lib/roi'
import { computeVerdict } from '../lib/verdict'
import type { QueueCard, RoiSettings } from '../types'
import { VerdictBadge } from './VerdictBadge'

interface Props {
  queue: QueueCard[]
  settings: RoiSettings
  onSelect: (id: string) => void
}

export function QueueBoard({ queue, settings, onSelect }: Props) {
  if (!queue.length) {
    return (
      <div className="rounded-3xl border border-dashed border-slate-700 bg-[#1e293b]/60 px-4 py-10 text-center text-sm text-slate-400">
        No cards in the queue yet. Upload photos or paste details to start.
      </div>
    )
  }

  return (
    <div className="overflow-hidden rounded-3xl border border-slate-700/80 bg-[#1e293b]">
      <div className="hidden grid-cols-[72px_minmax(0,1.4fr)_repeat(3,minmax(0,0.6fr))_minmax(0,0.7fr)_minmax(0,0.7fr)_auto] gap-3 border-b border-slate-700 px-4 py-3 text-[11px] font-semibold uppercase tracking-wide text-slate-400 md:grid">
        <span>Card</span>
        <span>Identified</span>
        <span>Raw</span>
        <span>PSA 9</span>
        <span>PSA 10</span>
        <span>Net 10</span>
        <span>Net 9</span>
        <span>Verdict</span>
      </div>
      <ul>
        {queue.map((card) => {
          const analysis = card.analysis
          const roi = analysis ? computeRoi(analysis, settings) : null
          const verdict = analysis && roi ? computeVerdict(analysis, roi) : null
          const title = analysis
            ? `${analysis.identification.year} ${analysis.identification.playerOrPokemon}`
            : card.textOnly || card.textOverride || 'Untitled card'
          return (
            <li key={card.id} className="border-b border-slate-800 last:border-0">
              <button
                type="button"
                onClick={() => onSelect(card.id)}
                className="grid w-full grid-cols-[64px_1fr] items-center gap-3 px-4 py-3 text-left hover:bg-slate-800/50 md:grid-cols-[72px_minmax(0,1.4fr)_repeat(3,minmax(0,0.6fr))_minmax(0,0.7fr)_minmax(0,0.7fr)_auto]"
              >
                <Thumb card={card} />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate font-medium text-white">{title}</p>
                    {card.example ? (
                      <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-200 ring-1 ring-amber-400/30">
                        Example data
                      </span>
                    ) : null}
                    <StatusPill status={card.status} />
                  </div>
                  <p className="mt-1 truncate text-xs text-slate-400">
                    {analysis ? formatPsaEntryString(analysis.identification) : card.error || 'Waiting for live comps…'}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-3 text-xs text-slate-300 md:hidden">
                    <span>Raw {formatMoney(analysis?.comps.raw.average)}</span>
                    <span>10 {formatMoney(analysis?.comps.psa10.average)}</span>
                    <span>Net {formatMoney(roi?.netPsa10)}</span>
                    {verdict ? <VerdictBadge kind={verdict.kind} label={verdict.label} /> : null}
                  </div>
                </div>
                <span className="hidden text-sm text-slate-200 md:block">{formatMoney(analysis?.comps.raw.average)}</span>
                <span className="hidden text-sm text-slate-200 md:block">{formatMoney(analysis?.comps.psa9.average)}</span>
                <span className="hidden text-sm text-slate-200 md:block">{formatMoney(analysis?.comps.psa10.average)}</span>
                <span className={`hidden text-sm md:block ${tone(roi?.netPsa10)}`}>{formatMoney(roi?.netPsa10)}</span>
                <span className={`hidden text-sm md:block ${tone(roi?.netPsa9)}`}>{formatMoney(roi?.netPsa9)}</span>
                <span className="hidden md:block">
                  {verdict ? <VerdictBadge kind={verdict.kind} label={verdict.label} /> : <span className="text-xs text-slate-500">—</span>}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function Thumb({ card }: { card: QueueCard }) {
  if (card.images[0]) {
    return <img src={card.images[0]} alt="" className="h-16 w-12 rounded-lg object-cover ring-1 ring-slate-600" />
  }
  return (
    <div className="flex h-16 w-12 items-center justify-center rounded-lg bg-slate-800 text-[10px] font-semibold text-slate-400 ring-1 ring-slate-600">
      {card.analysis?.identification.sportOrCategory === 'Pokemon' ? 'TCG' : 'CARD'}
    </div>
  )
}

function StatusPill({ status }: { status: QueueCard['status'] }) {
  const label = status === 'analyzing' ? 'Analyzing' : status === 'queued' ? 'Queued' : status === 'error' ? 'Error' : 'Ready'
  const color =
    status === 'error'
      ? 'text-rose-300'
      : status === 'analyzing'
        ? 'text-amber-200'
        : status === 'queued'
          ? 'text-slate-400'
          : 'text-emerald-300'
  return <span className={`text-[11px] font-medium ${color}`}>{label}</span>
}

function tone(value: number | null | undefined): string {
  if (value == null) return 'text-slate-400'
  return value >= 0 ? 'text-emerald-300' : 'text-rose-300'
}
