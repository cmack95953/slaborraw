import { describe, expect, it } from 'vitest'
import { compFromSales } from '../../worker/src/soldComps'

describe('price source', () => {
  it('does not invent a PSA price when graded sales are missing', () => {
    const raw = compFromSales([
      { title: 'raw', price: 40, soldAt: null, url: 'https://ebay.com/raw', platform: 'eBay' },
    ])
    const psa10 = compFromSales([])
    expect(raw.average).toBe(40)
    expect(psa10.average).toBeNull()
    expect(psa10.saleCount).toBe(0)
  })
})
