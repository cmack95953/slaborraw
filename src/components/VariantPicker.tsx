import type { CardIdentification, CardVariant } from '../types'

export function variantLabel(card: CardIdentification | null | undefined): string {
  if (!card) return 'Variant'
  const parallel = card.officialParallel || card.subsetInsert || 'Base'
  const run = card.printRun ? ` ${card.printRun}` : ''
  const auto = card.isAuto && !/\bauto/i.test(parallel) ? ' Auto' : ''
  return `${parallel}${auto}${run}`.trim()
}

export function VariantPicker({
  open,
  card,
  onClose,
  onPick,
}: {
  open: boolean
  card: CardIdentification | null
  onClose: () => void
  onPick: (variant: CardVariant, isAuto: boolean) => void
}) {
  if (!open || !card) return null
  const variants = card.variants?.length
    ? card.variants
    : [{ label: variantLabel(card), officialParallel: card.officialParallel, printRun: card.printRun, subsetInsert: card.subsetInsert }]

  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/60" onClick={onClose}>
      <div className="w-full rounded-t-[28px] bg-[#0f172a] px-4 pb-6 pt-4 safe-bottom" onClick={(event) => event.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-semibold text-white">Variant</h2>
          <button type="button" onClick={onClose} className="text-sm text-slate-300">Close</button>
        </div>
        <div className="flex flex-wrap gap-2">
          {variants.map((variant) => (
            <button
              key={variant.label}
              type="button"
              onClick={() => onPick(variant, Boolean(card.isAuto))}
              className={`rounded-full px-3 py-2 text-xs font-semibold ${variant.officialParallel === card.officialParallel && variant.printRun === card.printRun ? 'bg-teal-300 text-slate-950' : 'bg-white/10 text-white'}`}
            >
              {variant.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => onPick({
            label: variantLabel(card),
            officialParallel: card.officialParallel,
            printRun: card.printRun,
            subsetInsert: card.subsetInsert,
          }, !card.isAuto)}
          className={`mt-3 h-11 w-full rounded-2xl text-sm font-semibold ${card.isAuto ? 'bg-amber-300 text-slate-950' : 'border border-white/15 text-white'}`}
        >
          {card.isAuto ? 'Auto on' : 'Auto off'}
        </button>
      </div>
    </div>
  )
}
