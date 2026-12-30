import { describe, expect, it } from 'vitest'
import { fillFromRaw, NO_PSA_SALES } from '../../worker/src/compsFallback'

describe('new-card price fallback', () => {
  it('estimates PSA prices from raw when graded sales are missing', () => {
    const filled = fillFromRaw(
      { average: 40, saleCount: 3, sourceTag: 'exact', estimationMethod: null },
      { average: null, saleCount: 0, sourceTag: 'estimated', estimationMethod: 'Unavailable' },
      { average: null, saleCount: 0, sourceTag: 'estimated', estimationMethod: 'Unavailable' },
    )
    expect(filled.filled).toBe(true)
    expect(filled.psa9.average).toBe(48)
    expect(filled.psa10.average).toBe(120)
    expect(filled.psa10.estimationMethod).toContain(NO_PSA_SALES)
  })
})
