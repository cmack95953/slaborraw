import { traitBadges } from '../lib/cardTraits'
import type { CardIdentification } from '../types'

export function TraitBadges({ card }: { card: CardIdentification | null | undefined }) {
  const badges = traitBadges(card)
  if (!badges.length) return null
  return (
    <span className="inline-flex gap-1">
      {badges.map((badge) => (
        <span key={badge} className="rounded-full bg-amber-300 px-1.5 py-0.5 text-[10px] font-semibold text-slate-950">
          {badge}
        </span>
      ))}
    </span>
  )
}
