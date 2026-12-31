import { describe, expect, it } from 'vitest'
import { correctCardYear } from '../../worker/src/cardYear'
import { compFromSales, saleMatchesCard, soldQuery } from '../../worker/src/soldComps'

const card = {
  year: '2026',
  manufacturer: 'Topps',
  setName: 'Chrome',
  playerOrPokemon: 'Mason Graham',
  cardNumber: '70',
  officialParallel: 'Blue RayWave',
  printRun: '/150',
}

describe('sold comps', () => {
  it('keeps only exact Blue RayWave /150 raw sales', () => {
    expect(saleMatchesCard('2026 Topps Chrome Mason Graham Blue RayWave /150 #70', card)).toBe(true)
    expect(saleMatchesCard('2026 Topps Chrome Mason Graham #70', card)).toBe(false)
    expect(saleMatchesCard('2026 Topps Chrome Mason Graham Blue Refractor /150 #70', card)).toBe(false)
    expect(saleMatchesCard('2026 Topps Chrome Mason Graham Blue RayWave /150 #70 PSA 10', card)).toBe(false)
  })

  it('averages the real sold prices', () => {
    const comp = compFromSales([
      { title: 'a', price: 1.04, soldAt: '2026-12-24', url: 'https://ebay.com/1', platform: 'eBay' },
      { title: 'b', price: 1.5, soldAt: '2026-12-19', url: 'https://ebay.com/2', platform: 'eBay' },
    ])
    expect(comp.average).toBe(1.27)
    expect(comp.saleCount).toBe(2)
    expect(comp.sourceTag).toBe('exact')
  })

  it('returns no sales instead of an estimate', () => {
    expect(compFromSales([]).average).toBeNull()
    expect(compFromSales([]).estimationMethod).toBe('No sales found')
  })

  it('searches the 2026 set, parallel, and serial', () => {
    const query = soldQuery(card)
    expect(query).toContain('2026')
    expect(query).toContain('Blue RayWave')
    expect(query).toContain('/150')
  })

  it('corrects Mason Graham #70 Topps Chrome Football to 2026', () => {
    expect(correctCardYear({
      year: '2025',
      manufacturer: 'Topps',
      setName: 'Chrome',
      cardNumber: '70',
      playerOrPokemon: 'Mason Graham',
      sportOrCategory: 'Football',
      isRookie: true,
    })).toMatchObject({ year: '2026', isRookie: false })
  })
})
