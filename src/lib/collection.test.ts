import { describe, expect, it } from 'vitest'
import type { QueueCard } from '../types'
import { changeSinceLastRefresh, latestPriceUpdate } from './collection'

function card(partial: Partial<QueueCard>): QueueCard {
  return {
    id: '1',
    status: 'done',
    error: null,
    images: [],
    textOverride: '',
    textOnly: '',
    analysis: null,
    example: false,
    createdAt: 1,
    stage: null,
    stageLabel: null,
    previewName: null,
    previewIdentification: null,
    previewComps: null,
    awaitingBack: false,
    holdingKind: 'raw',
    holdingLabel: '',
    quantity: 1,
    heldPrice: 10,
    priceUpdatedAt: 100,
    pricePoints: [],
    needsPriceRefresh: false,
    collectionKey: null,
    condition: 'nm',
    lotName: null,
    addedToCollection: false,
    pregrade: null,
    pregradePending: false,
    retakeGuidance: [],
    ...partial,
  }
}

describe('collection price helpers', () => {
  it('uses the last two refresh points for change', () => {
    expect(
      changeSinceLastRefresh(
        card({
          pricePoints: [
            { day: '2026-12-28', value: 10 },
            { day: '2026-12-30', value: 14 },
            { day: '2026-12-30', value: 12 },
          ],
        }),
      ),
    ).toBe(-2)
  })

  it('returns the newest collection timestamp', () => {
    expect(latestPriceUpdate([card({ priceUpdatedAt: 10 }), card({ id: '2', priceUpdatedAt: 40 })])).toBe(40)
  })
})
