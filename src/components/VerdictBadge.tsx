import type { VerdictKind } from '../types'

const STYLES: Record<VerdictKind, string> = {
  GRADE: 'bg-emerald-500/15 text-emerald-300 ring-emerald-400/40',
  BORDERLINE: 'bg-amber-500/15 text-amber-300 ring-amber-400/40',
  SELL_RAW: 'bg-rose-500/15 text-rose-300 ring-rose-400/40',
}

export function VerdictBadge({ kind, label }: { kind: VerdictKind; label: string }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold tracking-wide ring-1 ${STYLES[kind]}`}>
      {label}
    </span>
  )
}
