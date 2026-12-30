import type { VerdictKind } from '../types'

const STYLES: Record<VerdictKind, string> = {
  GRADE: 'bg-emerald-400/15 text-emerald-300 shadow-[0_0_18px_rgba(16,185,129,0.35)]',
  BORDERLINE: 'bg-amber-400/15 text-amber-300 shadow-[0_0_18px_rgba(245,158,11,0.28)]',
  SELL_RAW: 'bg-rose-400/15 text-rose-300 shadow-[0_0_18px_rgba(244,63,94,0.28)]',
  HOLD_RAW: 'bg-sky-400/15 text-sky-200',
}

export function VerdictBadge({ kind, label }: { kind: VerdictKind; label: string }) {
  return (
    <span className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2 py-1 text-[10px] font-semibold ${STYLES[kind]}`}>
      {kind === 'BORDERLINE' ? 'GEM-OR-BUST' : label}
    </span>
  )
}
