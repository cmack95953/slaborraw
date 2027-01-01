import { describe, expect, it } from 'vitest'
import { defaultPlayersFor } from '../config/opportunityPlayers'
import { parseEbayActiveHtml } from '../../worker/src/ebayActiveHtml'
import { parseListingCard, soldGradeArg } from '../../worker/src/opportunityParse'
import { buildDeal, filterDeals, qualifyingExactSales, sortBuyNow, sortEndingSoon } from '../../worker/src/opportunityDeals'
import { ebayPageBlocked, saleRejectReason } from '../../worker/src/soldComps'
import { scanPlayerOpportunities } from '../../worker/src/opportunities'
import { ebayProductionReady } from '../../worker/src/ebayBrowse'
import { shouldAskForBack } from '../../worker/src/pipeline'
import { readFileSync } from 'node:fs'

const mahomes = parseListingCard('2017 Panini Prizm Patrick Mahomes Silver RC #269 PSA 10', 'Patrick Mahomes', 'NFL')!

function sale(price: number, soldAt: string, id: string) {
  return {
    title: '2017 Panini Prizm Patrick Mahomes Silver RC #269 PSA 10',
    price,
    soldAt,
    url: `https://www.ebay.com/itm/${id}`,
    platform: 'eBay',
  }
}

describe('opportunity players', () => {
  it('seeds at least 30 unique names per sport and prioritizes QBs, scorers, and HR hitters', () => {
    for (const sport of ['NFL', 'NBA', 'MLB'] as const) {
      const players = defaultPlayersFor(sport)
      expect(players.length).toBeGreaterThanOrEqual(30)
      expect(new Set(players.map((player) => player.name)).size).toBe(players.length)
    }
    expect(defaultPlayersFor('NFL')[0]?.role).toBe('qb')
    expect(defaultPlayersFor('NBA')[0]?.role).toBe('scorer')
    expect(defaultPlayersFor('MLB')[0]?.role).toBe('hr')
  })
})

describe('listing parse and exact comps', () => {
  it('parses year, set, parallel, serial, auto, rookie, and grade', () => {
    const card = parseListingCard('2023 Panini Prizm Victor Wembanyama Silver RC Auto /99 #136', 'Victor Wembanyama', 'NBA')
    expect(card).toMatchObject({
      year: '2023',
      setName: 'Prizm',
      officialParallel: 'Silver',
      printRun: '/99',
      isAuto: true,
      isRookie: true,
      isSerial: true,
    })
    expect(mahomes.grade.label).toBe('PSA 10')
    expect(soldGradeArg(mahomes)).toBe('psa10')
  })

  it('matches PSA 10 only against PSA 10 and raw only against raw', () => {
    expect(saleRejectReason('2017 Panini Prizm Patrick Mahomes Silver RC #269 PSA 10', mahomes, 'psa10')).toBeNull()
    expect(saleRejectReason('2017 Panini Prizm Patrick Mahomes Silver RC #269 PSA 9', mahomes, 'psa10')).toBe('not PSA 10')
    expect(saleRejectReason('2017 Panini Prizm Patrick Mahomes Silver RC #269', mahomes, 'psa10')).toBe('not PSA 10')
    const raw = parseListingCard('2017 Panini Prizm Patrick Mahomes Silver RC #269', 'Patrick Mahomes', 'NFL')!
    expect(saleRejectReason('2017 Panini Prizm Patrick Mahomes Silver RC #269', raw, 'raw')).toBeNull()
    expect(saleRejectReason('2017 Panini Prizm Patrick Mahomes Silver RC #269 PSA 10', raw, 'raw')).toBe('graded')
    expect(saleRejectReason('2017 Panini Prizm Patrick Mahomes Silver #269 PSA 10', mahomes, { grader: 'BGS', grade: '9.5' })).toBe('grade mismatch')
  })

  it('requires 2 dated sales in 180 days and skips listings under $200', () => {
    const now = Date.parse('2027-01-01T00:00:00Z')
    const sales = [
      sale(1000, '2026-12-20', '111111111111'),
      sale(980, '2026-12-10', '222222222222'),
      sale(1020, '2026-11-01', '333333333333'),
      sale(400, '2026-05-01', '444444444444'),
    ]
    expect(qualifyingExactSales(sales, mahomes, now)).toHaveLength(3)
    const listing = {
      id: '555555555555',
      title: mahomes.playerOrPokemon,
      url: 'https://www.ebay.com/itm/555555555555',
      imageUrl: null,
      format: 'bin' as const,
      price: 700,
      shipping: 10,
      bidCount: null,
      endsAt: null,
      source: 'ebay' as const,
    }
    const deal = buildDeal({ listing: { ...listing, title: '2017 Panini Prizm Patrick Mahomes Silver RC #269 PSA 10' }, card: mahomes, sport: 'NFL', sales, now })
    expect(deal?.discountPct).toBeGreaterThanOrEqual(20)
    expect(deal?.compAverage).toBe(1000)
    expect(buildDeal({ listing: { ...listing, price: 180, shipping: 10, title: listing.title }, card: mahomes, sport: 'NFL', sales, now })).toBeNull()
    expect(buildDeal({ listing: { ...listing, title: '2017 Panini Prizm Patrick Mahomes Silver RC #269 PSA 10' }, card: mahomes, sport: 'NFL', sales: sales.slice(0, 2), now })).not.toBeNull()
    expect(buildDeal({ listing: { ...listing, title: '2017 Panini Prizm Patrick Mahomes Silver RC #269 PSA 10' }, card: mahomes, sport: 'NFL', sales: sales.slice(0, 1), now })).toBeNull()
  })

  it('filters serial, auto, rookie, discount, and price, then sorts auctions and BIN', () => {
    const now = Date.parse('2027-01-01T00:00:00Z')
    const sales = [
      sale(1000, '2026-12-20', '111111111111'),
      sale(1000, '2026-12-10', '222222222222'),
      sale(1000, '2026-12-01', '333333333333'),
    ]
    const bin = buildDeal({
      listing: {
        id: '1',
        title: '2017 Panini Prizm Patrick Mahomes Silver RC #269 PSA 10',
        url: 'https://www.ebay.com/itm/1',
        imageUrl: null,
        format: 'bin',
        price: 700,
        shipping: 0,
        bidCount: null,
        endsAt: null,
        source: 'ebay',
      },
      card: mahomes,
      sport: 'NFL',
      sales,
      now,
    })!
    const auction = { ...bin, id: '2', format: 'auction' as const, endsAt: '2027-01-01T02:00:00Z', discountPct: 25 }
    const later = { ...auction, id: '3', endsAt: '2027-01-02T02:00:00Z' }
    expect(filterDeals([bin], { rookie: true, serial: false, auto: false }, 'slab')).toHaveLength(1)
    expect(filterDeals([bin], { auto: true }, 'slab')).toHaveLength(0)
    expect(filterDeals([bin], { minDiscount: 40 }, 'slab')).toHaveLength(0)
    expect(sortBuyNow([{ ...bin, discountPct: 21 }, { ...bin, id: '9', discountPct: 40 }])[0]?.discountPct).toBe(40)
    expect(sortEndingSoon([later, auction]).map((deal) => deal.id)).toEqual(['2', '3'])
  })
})

describe('active eBay HTML', () => {
  it('parses title, price, shipping, and item url', () => {
    const html = `<li class="s-item"><a href="https://www.ebay.com/itm/123456789012"><img src="https://i.ebayimg.com/card.jpg" /></a><div class="s-item__title">2017 Panini Prizm Patrick Mahomes Silver #269</div><span class="s-item__price">$250.00</span><span>+$5.00 shipping</span></li>`
    expect(parseEbayActiveHtml(html, 'bin')[0]).toMatchObject({
      title: '2017 Panini Prizm Patrick Mahomes Silver #269',
      price: 250,
      shipping: 5,
      format: 'bin',
    })
  })
})

describe('app wiring', () => {
  it('adds the Opportunities tab without touching Ripz files', () => {
    const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8')
    expect(app).toContain('OpportunitiesScreen')
    expect(app).toContain('ariaLabel="Opportunities"')
    expect(app).toContain("setTab('opportunities')")
    expect(app).toContain("tab === 'snap'")
    expect(app).toContain('awaitingBack: true')
    const scan = readFileSync(new URL('../components/ScanScreen.tsx', import.meta.url), 'utf8')
    expect(scan).toContain('onCapture')
    const feed = readFileSync(new URL('./opportunities/scan.ts', import.meta.url), 'utf8')
    expect(feed).toContain('fetchOpportunityStatus')
    expect(feed).not.toContain('scanPlayerOnDevice')
  })
})

describe('deals setup and scan back-request', () => {
  it('does not treat sandbox or missing keys as a live Deals scanner', async () => {
    expect(ebayProductionReady({})).toBe(false)
    expect(ebayProductionReady({ EBAY_CLIENT_ID: 'id', EBAY_CLIENT_SECRET: 'secret', EBAY_ENV: 'sandbox' })).toBe(false)
    const result = await scanPlayerOpportunities({ EBAY_ENV: 'sandbox' }, { player: 'Bo Nix', sport: 'NFL', hold: 'raw' })
    expect(result.deals).toEqual([])
    expect(result.fallback).toBeNull()
    expect(result.reason).toMatch(/production eBay Browse API keys/)
  })

  it('treats eBay 403 error pages as blocked', () => {
    expect(ebayPageBlocked(403, '<html><title>Error Page | eBay</title></html>')).toBe(true)
  })

  it('asks for the back when the front has a player but no confirmed set or card number', () => {
    expect(shouldAskForBack({
      playerOrPokemon: 'Bo Nix',
      cardNumber: '',
      setConfidence: 'medium',
      confidence: 'medium',
      candidateSets: [],
    } as never, 1, false)).toBe(true)
    expect(shouldAskForBack({
      playerOrPokemon: 'Charizard ex',
      cardNumber: '199/165',
      setConfidence: 'high',
      confidence: 'high',
      candidateSets: [],
    } as never, 1, false)).toBe(false)
  })
})
