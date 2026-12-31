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
  return marketPrice(card)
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

export function soldComp(card: QueueCard) {
  if (card.holdingKind === 'psa10') return card.analysis?.comps.psa10 ?? null
  if (card.holdingKind === 'psa9') return card.analysis?.comps.psa9 ?? null
  return card.analysis?.comps.raw ?? card.previewComps?.raw ?? null
}

export function gradeSalePrice(card: QueueCard, grade: 'raw' | 'psa9' | 'psa10'): number | null {
  if (card.pricePending) return null
  const comp = card.analysis?.comps[grade] ?? card.previewComps?.[grade] ?? null
  if (!comp || comp.sourceTag !== 'exact' || comp.average == null || comp.saleCount < 1) return null
  return comp.average
}

export function gradePriceLoading(card: QueueCard, grade: 'raw' | 'psa9' | 'psa10'): boolean {
  if (card.pricePending) return true
  if (card.status !== 'analyzing' && card.status !== 'queued') return false
  return !(card.analysis?.comps[grade] ?? card.previewComps?.[grade])
}

export function marketPrice(card: QueueCard): number | null {
  if (card.pricePending) return null
  const comp = soldComp(card)
  if (!comp || comp.sourceTag !== 'exact' || comp.average == null || comp.saleCount < 1) return null
  return comp.average
}

export function priceSourceLabel(card: QueueCard): string {
  if (card.pricePending) return 'Looking up…'
  const comp = soldComp(card)
  if (!comp || comp.average == null || comp.saleCount < 1) return 'No sales found'
  const avg = comp.average.toLocaleString(undefined, { style: 'currency', currency: 'USD' })
  return `${card.priceSource || 'eBay sold'} · ${comp.saleCount} sale${comp.saleCount === 1 ? '' : 's'} · avg ${avg}`
}

export function cardsWithoutSales(cards: QueueCard[]): number {
  return cards.filter((card) => !card.pricePending && marketPrice(card) == null && (card.analysis || card.previewIdentification)).length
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
