import { ChevronRight } from 'lucide-react'
import { formatMoney } from '../lib/roi'
import type { SaleGrade } from '../lib/searchLinks'

export function PriceTile({
  label,
  grade,
  value,
  tag,
  large = false,
  pending = false,
  note,
  onOpen,
}: {
  label: string
  grade: SaleGrade
  value: number | null
  tag?: string
  large?: boolean
  pending?: boolean
  note?: string | null
  onOpen?: (grade: SaleGrade) => void
}) {
  const body = (
    <>
      <div className="flex items-center justify-between gap-1">
        <p className={`${large ? 'text-[11px]' : 'text-[10px]'} uppercase tracking-wide text-slate-500`}>{label}</p>
        {onOpen ? <ChevronRight size={12} className="text-slate-500" /> : null}
      </div>
      {value == null && pending ? (
        <div className="skeleton mt-1 h-4 w-12 rounded" />
      ) : (
        <p className={`${large ? 'text-lg' : 'text-sm'} font-semibold text-white`}>{value == null ? '—' : formatMoney(value)}</p>
      )}
      {note ? <p className="text-[10px] leading-3 text-amber-200">{note}</p> : value == null ? <p className="text-[10px] text-slate-400">No sales found</p> : tag === 'exact' ? <p className="text-[10px] text-slate-400">eBay sold</p> : null}
    </>
  )

  if (!onOpen) {
    return <div className={`rounded-xl bg-[#0f172a] ${large ? 'p-3' : 'px-2 py-1.5'}`}>{body}</div>
  }

  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation()
        onOpen(grade)
      }}
      className={`rounded-xl bg-[#0f172a] text-left ring-1 ring-transparent transition active:scale-[0.98] active:bg-[#162033] active:ring-emerald-400/40 ${large ? 'p-3' : 'px-2 py-1.5'}`}
    >
      {body}
    </button>
  )
}
