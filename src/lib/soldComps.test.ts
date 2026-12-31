import { describe, expect, it } from 'vitest'
import { correctCardYear } from '../../worker/src/cardYear'
import { compFromSales, listingUrlAllowed, parseEbaySoldHtml, saleMatchesCard, soldQuery } from '../../worker/src/soldComps'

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
    expect(saleMatchesCard('2026 Topps Chrome Mason Graham Blue Ray Wave Refractor /150 #70', card)).toBe(true)
    expect(saleMatchesCard('Lot of 2026 Topps Chrome Mason Graham Blue RayWave /150 #70', card)).toBe(false)
    expect(saleMatchesCard('2026 Topps Chrome Mason Graham #170', { ...card, officialParallel: null, printRun: null })).toBe(false)
  })

  it('parses sold title, price, date, url, and image from eBay HTML', () => {
    const html = `<li class="s-item"><a class="s-item__link" href="https://www.ebay.com/itm/123"><img src="https://i.ebayimg.com/card.jpg" /></a><div class="s-item__title">2026 Topps Chrome Mason Graham Blue RayWave /150 #70</div><span class="s-item__price">$1.04</span><span>Sold Dec 24, 2026</span></li>`
    expect(parseEbaySoldHtml(html)).toEqual([{
      title: '2026 Topps Chrome Mason Graham Blue RayWave /150 #70',
      price: 1.04,
      soldAt: 'Dec 24, 2026',
      url: 'https://www.ebay.com/itm/123',
      platform: 'eBay',
      imageUrl: 'https://i.ebayimg.com/card.jpg',
    }])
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

  it('keeps eBay comps only for item URLs and 130point comps only on that domain', () => {
    expect(listingUrlAllowed('https://www.ebay.com/itm/123456789012', 'eBay')).toBe(true)
    expect(listingUrlAllowed('https://www.ebay.com/sch/i.html?_nkw=mason', 'eBay')).toBe(false)
    expect(listingUrlAllowed('https://130point.com/sales/item/1', '130point')).toBe(true)
    expect(listingUrlAllowed('https://example.com/sale', '130point')).toBe(false)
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
