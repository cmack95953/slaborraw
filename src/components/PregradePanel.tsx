import type { PregradeResult } from '../types'

export function PregradePanel({
  pregrade,
  busy,
  onRun,
}: {
  pregrade: PregradeResult | null
  busy: boolean
  onRun: () => void
}) {
  return (
    <section className="mt-3 rounded-2xl bg-[#0f172a] p-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-white">Pre-grade</p>
          <p className="text-[11px] text-slate-400">Estimate only, not a PSA grade.</p>
        </div>
        <button type="button" onClick={onRun} disabled={busy} className="h-10 rounded-xl bg-white px-3 text-xs font-semibold text-slate-950 disabled:opacity-50">
          {busy ? 'Checking…' : pregrade ? 'Run again' : 'Pre-grade'}
        </button>
      </div>
      {pregrade && !pregrade.usable ? (
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-amber-100">
          {pregrade.retakeGuidance.map((item) => <li key={item}>{item}</li>)}
        </ul>
      ) : null}
      {pregrade?.usable ? (
        <div className="mt-3 space-y-2">
          <p className="text-lg font-semibold text-white">
            PSA {pregrade.estimatedGrade}
            <span className="ml-2 text-sm font-normal text-slate-300">
              range {pregrade.rangeLow}–{pregrade.rangeHigh} · {pregrade.confidence} confidence
            </span>
          </p>
          <Score label="Centering" score={pregrade.centering.score} note={`${pregrade.centering.frontLR} / ${pregrade.centering.frontTB} front, ${pregrade.centering.backLR} / ${pregrade.centering.backTB} back. ${pregrade.centering.notes}`} />
          <Score label="Corners" score={pregrade.corners.score} note={pregrade.corners.notes} />
          <Score label="Edges" score={pregrade.edges.score} note={pregrade.edges.notes} />
          <Score label="Surface" score={pregrade.surface.score} note={pregrade.surface.notes} />
          {pregrade.flaws.length ? (
            <ul className="list-disc space-y-1 pl-5 text-sm text-slate-300">
              {pregrade.flaws.map((flaw) => <li key={flaw}>{flaw}</li>)}
            </ul>
          ) : null}
        </div>
      ) : null}
    </section>
  )
}

function Score({ label, score, note }: { label: string; score: number; note: string }) {
  return (
    <div>
      <div className="flex items-center justify-between text-xs text-slate-300">
        <span>{label}</span>
        <span>{score}/10</span>
      </div>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-white/10">
        <div className="h-full rounded-full bg-emerald-400" style={{ width: `${Math.max(8, score * 10)}%` }} />
      </div>
      <p className="mt-1 text-[11px] leading-4 text-slate-400">{note}</p>
    </div>
  )
}
