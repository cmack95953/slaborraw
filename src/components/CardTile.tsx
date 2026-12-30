import { motion, useReducedMotion } from 'framer-motion'
import { formatPsaEntryString } from '../lib/psaFormatter'
import { computeRoi, formatMoney } from '../lib/roi'
import type { SaleGrade } from '../lib/searchLinks'
import { computeVerdict } from '../lib/verdict'
import type { QueueCard, RoiSettings } from '../types'
import { PriceTile } from './PriceTile'
import { VerdictBadge } from './VerdictBadge'

export function CardTile({
  card,
  settings,
  onOpen,
  onPrice,
}: {
  card: QueueCard
  settings: RoiSettings
  onOpen: () => void
  onPrice?: (grade: SaleGrade) => void
}) {
  const reduce = useReducedMotion()
  const analysis = card.analysis
  const roi = analysis ? computeRoi(analysis, settings) : null
  const verdict = analysis && roi ? computeVerdict(analysis, roi) : null
  const name = analysis?.identification.playerOrPokemon || card.previewName || 'New snap'
  const raw = analysis?.comps.raw.average ?? card.previewComps?.raw?.average ?? null
  const psa9 = analysis?.comps.psa9.average ?? card.previewComps?.psa9?.average ?? null
  const psa10 = analysis?.comps.psa10.average ?? card.previewComps?.psa10?.average ?? null

  return (
    <motion.div
      layout={!reduce}
      initial={reduce ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="w-full rounded-[24px] border border-white/8 bg-[#1e293b] p-3 text-left shadow-lg shadow-black/20"
    >
      <div className="flex gap-3">
        <button type="button" onClick={onOpen} className="relative h-[112px] w-[80px] shrink-0 overflow-hidden rounded-[14px] bg-[#0f172a] ring-1 ring-white/10">
          {card.images[0] ? (
            <img src={card.images[0]} alt="" className="h-full w-full object-cover" />
          ) : (
            <div className="skeleton h-full w-full" />
          )}
        </button>
        <div className="min-w-0 flex-1">
          <button type="button" onClick={onOpen} className="flex w-full items-start justify-between gap-2 text-left">
            <div className="min-w-0 flex-1">
              <p className="truncate text-base font-semibold text-white">{name}</p>
              <p className="mt-0.5 truncate text-xs text-slate-400">
                {analysis ? formatPsaEntryString(analysis.identification) : card.stageLabel || statusLabel(card)}
              </p>
            </div>
            {analysis?.identification.slabbed ? <span className="rounded-full bg-white/10 px-2 py-1 text-[10px] font-semibold text-slate-200">Already graded</span> : verdict ? <VerdictBadge kind={verdict.kind} label={verdict.label} /> : <StatusChip card={card} />}
          </button>
          {card.example ? <p className="mt-1 text-[10px] font-semibold uppercase tracking-wide text-amber-300">Example data</p> : null}
          <div className="mt-3 grid grid-cols-3 gap-1.5">
            <PriceTile label="Raw" grade="raw" value={raw} tag={analysis?.comps.raw.sourceTag ?? card.previewComps?.raw?.sourceTag} onOpen={analysis || card.previewIdentification ? onPrice : undefined} />
            <PriceTile label="PSA 9" grade="psa9" value={psa9} tag={analysis?.comps.psa9.sourceTag ?? card.previewComps?.psa9?.sourceTag} onOpen={analysis || card.previewIdentification ? onPrice : undefined} />
            <PriceTile label="PSA 10" grade="psa10" value={psa10} tag={analysis?.comps.psa10.sourceTag ?? card.previewComps?.psa10?.sourceTag} onOpen={analysis || card.previewIdentification ? onPrice : undefined} />
          </div>
          <div className="mt-2 flex gap-3 text-xs">
            <span className={tone(roi?.netPsa10)}>Net 10 {formatMoney(roi?.netPsa10)}</span>
            <span className={tone(roi?.netPsa9)}>Net 9 {formatMoney(roi?.netPsa9)}</span>
          </div>
        </div>
      </div>
    </motion.div>
  )
}

function StatusChip({ card }: { card: QueueCard }) {
  const label = card.status === 'error' ? 'Error' : card.stageLabel || (card.status === 'queued' ? 'Queued' : 'Working')
  return <span className="rounded-full bg-white/5 px-2 py-1 text-[10px] font-semibold text-slate-300">{label}</span>
}

function statusLabel(card: QueueCard): string {
  if (card.status === 'error') return card.error || 'Failed'
  if (card.status === 'queued') return 'Queued'
  return 'Researching in the background'
}

function tone(value: number | null | undefined): string {
  if (value == null) return 'text-slate-500'
  return value >= 0 ? 'text-emerald-300' : 'text-rose-300'
}
