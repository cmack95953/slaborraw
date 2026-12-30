import type { HoldingKind, QueueCard } from '../types'

export function cardCollectionKey(card: QueueCard): string | null {
  const id = card.analysis?.identification
  if (!id) return null
  return [id.year, id.setName, id.cardNumber, id.playerOrPokemon, id.officialParallel, id.printRun, id.language, id.isAuto ? 'auto' : '', id.isRelic ? id.relicType || 'relic' : '']
    .map((part) => (part ?? '').trim().toLowerCase())
    .join('|')
}

export function heldGradeLabel(card: QueueCard): string {
  if (card.holdingKind === 'other') return card.holdingLabel || 'Other graded'
  if (card.holdingKind === 'psa10') return 'PSA 10'
  if (card.holdingKind === 'psa9') return 'PSA 9'
  if (card.holdingKind === 'psa8') return 'PSA 8'
  return 'Raw'
}

export function priceForHolding(card: QueueCard): number | null {
  if (card.heldPrice != null) return card.heldPrice
  const comps = card.analysis?.comps
  if (!comps) return null
  if (card.holdingKind === 'psa10') return comps.psa10.average
  if (card.holdingKind === 'psa9') return comps.psa9.average
  if (card.holdingKind === 'raw') return comps.raw.average
  if (card.holdingKind === 'psa8' || card.holdingKind === 'other') return card.heldPrice
  return null
}

export function holdingFromIdentification(card: QueueCard): { holdingKind: QueueCard['holdingKind']; holdingLabel: string } {
  const id = card.analysis?.identification
  if (!id?.slabbed) return { holdingKind: 'raw', holdingLabel: '' }
  const grade = (id.grade ?? '').replace(/[^0-9.]/g, '')
  if (id.grader === 'PSA' && grade === '10') return { holdingKind: 'psa10', holdingLabel: 'PSA 10' }
  if (id.grader === 'PSA' && grade === '9') return { holdingKind: 'psa9', holdingLabel: 'PSA 9' }
  if (id.grader === 'PSA' && grade === '8') return { holdingKind: 'psa8', holdingLabel: 'PSA 8' }
  const grader = id.grader && id.grader !== 'other' ? id.grader : 'Graded'
  return { holdingKind: 'other', holdingLabel: `${grader} ${id.grade ?? ''}`.trim() }
}

export function withCollectionDefaults(card: QueueCard): QueueCard {
  const detected = card.holdingKind ? { holdingKind: card.holdingKind, holdingLabel: card.holdingLabel ?? '' } : holdingFromIdentification(card)
  return {
    ...card,
    holdingKind: detected.holdingKind,
    holdingLabel: detected.holdingLabel,
    quantity: card.quantity ?? 1,
    heldPrice: card.heldPrice ?? priceForHolding({ ...card, holdingKind: detected.holdingKind, heldPrice: null } as QueueCard),
    priceUpdatedAt: card.priceUpdatedAt ?? card.createdAt ?? null,
    pricePoints: card.pricePoints ?? [],
    needsPriceRefresh: card.needsPriceRefresh ?? false,
    collectionKey: card.collectionKey ?? cardCollectionKey(card),
    condition: card.condition ?? 'nm',
    lotName: card.lotName ?? null,
    addedToCollection: card.addedToCollection ?? false,
  }
}

export function marketPrice(card: QueueCard): number | null {
  if (card.analysis?.identification.slabbed || card.holdingKind !== 'raw') {
    return priceForHolding(card) ?? card.heldPrice
  }
  return card.analysis?.comps.raw.average ?? card.previewComps?.raw?.average ?? card.heldPrice
}

export const CONDITION_LABELS: Record<QueueCard['condition'], string> = {
  nm: 'Near Mint',
  lp: 'Lightly Played',
  mp: 'Moderately Played',
  hp: 'Heavily Played',
  dmg: 'Damaged',
}

export function holdingFromChoice(kind: HoldingKind, label: string): { holdingKind: HoldingKind; holdingLabel: string } {
  return { holdingKind: kind, holdingLabel: kind === 'other' ? label.trim() : '' }
}

export function changeSinceLastRefresh(card: QueueCard): number {
  const points = card.pricePoints
  if (!points || points.length < 2) return 0
  return points[points.length - 1].value - points[points.length - 2].value
}

export function latestPriceUpdate(cards: QueueCard[]): number | null {
  const stamps = cards.map((card) => card.priceUpdatedAt).filter((value): value is number => Boolean(value))
  return stamps.length ? Math.max(...stamps) : null
}
