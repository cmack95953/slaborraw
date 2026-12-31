import { describe, expect, it } from 'vitest'
import {
  compFromSales,
  listingUrlAllowed,
  parseEbaySoldHtml,
  qualify,
  saleMatchesCard,
  soldQuery,
} from '../../worker/src/soldComps'
import { snapChecklistCard } from '../../worker/src/setChecklist'
import { CHROME_FOOTBALL_2025, CHROME_FOOTBALL_2026 } from '../../worker/src/chromeFootballChecklists'
import { matchOfficialParallel } from '../../worker/src/pipeline'
import { fullSetName, normalizeSetFields, parseSetInput } from './cardLabel'

describe('detect & price rebuild regressions', () => {
  it('parses, qualifies, and averages real Mason Graham eBay sold HTML (desktop + mobile slug URLs)', () => {
    const html = `
      <ul class="srp-results">
        <li class="s-card">
          <div class="su-card-container">
            <a href="https://m.ebay.com/itm/2026-Topps-Chrome-Mason-Graham/111111111111">link</a>
            <div class="s-card__title"><span>2026 Topps Chrome Mason Graham Blue RayWave Refractor /150 Cleveland Browns #70</span></div>
            <span class="s-card__price">$1.04</span>
            <span>Sold Dec 24, 2026</span>
          </div>
        </li>
        <li class="s-item">
          <a href="https://www.ebay.com/itm/222222222222">link</a>
          <div class="s-item__title">2026 Topps Chrome Football #70 Mason Graham Blue RayWave /150</div>
          <span class="s-item__price">$1.50</span>
          <span>Sold Dec 19, 2026</span>
        </li>
      </ul>
    `
    const card = {
      year: '2026',
      manufacturer: 'Topps',
      setName: 'Topps Chrome Football',
      playerOrPokemon: 'Mason Graham',
      cardNumber: '70',
      officialParallel: 'Blue RayWave Refractor',
      printRun: '/150',
      sportOrCategory: 'Football',
    }
    const query = soldQuery(card)
    expect(query).toBe('2026 Topps Chrome Mason Graham Blue RayWave /150')

    const parsed = parseEbaySoldHtml(html)
    expect(parsed).toHaveLength(2)
    const qualified = qualify(parsed, card, 'raw')
    expect(qualified).toHaveLength(2)
    expect(compFromSales(qualified)).toMatchObject({ average: 1.27, saleCount: 2, sourceTag: 'exact' })
  })

  it('allows SportsCardsPro / UltraBall / PriceCharting URLs with platform eBay and keeps multiple distinct sales on the same page', () => {
    expect(listingUrlAllowed('https://www.sportscardspro.com/game/football-cards-2025-topps-chrome/jayden-daniels-295', 'eBay')).toBe(true)
    expect(listingUrlAllowed('https://ultraball.com/cards/151/charizard-ex-199', 'eBay')).toBe(true)
    expect(listingUrlAllowed('https://m.ebay.com/itm/card-slug/123456789012', 'eBay')).toBe(true)
    expect(listingUrlAllowed('https://www.ebay.com/sch/i.html?_nkw=test', 'eBay')).toBe(false)

    const jdCard = {
      year: '2025',
      manufacturer: 'Topps',
      setName: 'Chrome Football',
      playerOrPokemon: 'Jayden Daniels',
      cardNumber: '295',
      officialParallel: null,
      printRun: null,
      sportOrCategory: 'Football',
    }
    const sales = [
      { title: '2025 Topps Chrome Football Jayden Daniels #295 Commanders', price: 1.06, soldAt: '2026-11-28', url: 'https://www.sportscardspro.com/game/football-cards-2025-topps-chrome/jayden-daniels-295', platform: 'eBay' },
      { title: '2025 Topps Chrome Base #295 Jayden Daniels Washington Commanders', price: 0.99, soldAt: '2026-11-23', url: 'https://www.sportscardspro.com/game/football-cards-2025-topps-chrome/jayden-daniels-295', platform: 'eBay' },
      { title: '2025 Topps Chrome #295 Jayden Daniels Commanders', price: 1.06, soldAt: '2026-11-04', url: 'https://www.sportscardspro.com/game/football-cards-2025-topps-chrome/jayden-daniels-295', platform: 'eBay' },
    ]
    const kept = qualify(sales, jdCard, 'raw')
    expect(kept).toHaveLength(3)
    expect(compFromSales(kept).average).toBe(1.04)
  })

  it('matches Pokemon sold titles without year and caps average to 5 most recent sales', () => {
    const poke = {
      year: '2023',
      manufacturer: 'Pokemon',
      setName: '151',
      playerOrPokemon: 'Charizard ex',
      cardNumber: '199/165',
      officialParallel: null,
      printRun: null,
      sportOrCategory: 'Pokemon',
    }
    expect(saleMatchesCard('Pokémon TCG Charizard ex 199/165 NM - SV: Scarlet & Violet 151 SIR Holo English', poke, 'raw')).toBe(true)
    expect(saleMatchesCard('Pokémon TCG Charizard ex 199/165 PSA 10', poke, 'raw')).toBe(false)
    expect(saleMatchesCard('Pokémon TCG Charizard ex 199/165 PSA 10', poke, 'psa10')).toBe(true)

    const sixSales = [
      { title: 'a', price: 100, soldAt: '2026-12-01', url: 'https://www.ebay.com/itm/1', platform: 'eBay' },
      { title: 'b', price: 20, soldAt: '2026-12-20', url: 'https://www.ebay.com/itm/2', platform: 'eBay' },
      { title: 'c', price: 20, soldAt: '2026-12-21', url: 'https://www.ebay.com/itm/3', platform: 'eBay' },
      { title: 'd', price: 20, soldAt: '2026-12-22', url: 'https://www.ebay.com/itm/4', platform: 'eBay' },
      { title: 'e', price: 20, soldAt: '2026-12-23', url: 'https://www.ebay.com/itm/5', platform: 'eBay' },
      { title: 'f', price: 20, soldAt: '2026-12-24', url: 'https://www.ebay.com/itm/6', platform: 'eBay' },
    ]
    // Oldest $100 sale must be excluded by 5-most-recent cap
    expect(compFromSales(sixSales)).toMatchObject({ average: 20, saleCount: 5 })
  })

  it('never duplicates year or manufacturer in set labels and parses typed set inputs cleanly', () => {
    expect(fullSetName({ year: '2025', manufacturer: 'Topps', setName: '2025 Topps Chrome Football', sportOrCategory: 'Football' })).toBe('2025 Topps Chrome Football')
    expect(fullSetName({ year: '2025', manufacturer: 'Topps Topps', setName: '2025 2025 Topps Chrome', sportOrCategory: 'Football' })).toBe('2025 Topps Chrome Football')
    expect(normalizeSetFields({ year: '2026', manufacturer: 'Topps', setName: '2026 Topps Chrome Football', sportOrCategory: 'Football' })).toEqual({
      year: '2026',
      manufacturer: 'Topps',
      setName: 'Chrome Football',
      sportOrCategory: 'Football',
    })
    expect(parseSetInput('2026 Topps Chrome Football', { year: '2025', manufacturer: 'Topps', setName: 'Chrome', sportOrCategory: 'Football' })).toEqual({
      label: '2026 Topps Chrome Football',
      year: '2026',
      manufacturer: 'Topps',
      setName: 'Chrome Football',
      sport: 'Football',
    })
  })

  it('never swaps Mason Graham #70 to Myles Garrett when checked against 2025 checklist', () => {
    const list2025 = Object.entries(CHROME_FOOTBALL_2025).map(([cardNumber, playerOrPokemon]) => ({ cardNumber, playerOrPokemon }))
    const list2026 = Object.entries(CHROME_FOOTBALL_2026).map(([cardNumber, playerOrPokemon]) => ({ cardNumber, playerOrPokemon }))
    const hit2025 = snapChecklistCard(list2025, 'Mason Graham', '70')
    expect(hit2025?.playerOrPokemon ?? 'Mason Graham').toBe('Mason Graham')
    expect(hit2025?.playerOrPokemon).not.toBe('Myles Garrett')
    expect(snapChecklistCard(list2026, 'Mason Graham', '70')).toEqual({ cardNumber: '70', playerOrPokemon: 'Mason Graham' })
  })

  it('maps step-by-step parallel traits (color, pattern, serial) to the set official parallel list', () => {
    const parallels = [
      { label: 'Base', officialParallel: null, printRun: null, subsetInsert: null },
      { label: 'Blue RayWave Refractor /150', officialParallel: 'Blue RayWave Refractor', printRun: '/150', subsetInsert: null },
      { label: 'Blue Refractor /150', officialParallel: 'Blue Refractor', printRun: '/150', subsetInsert: null },
      { label: 'Leather Refractor /50', officialParallel: 'Leather Refractor', printRun: '/50', subsetInsert: null },
    ]
    expect(matchOfficialParallel({
      isParallel: true,
      isNumbered: true,
      serial: '045/150',
      isAuto: false,
      color: 'Blue',
      refractorPattern: 'RayWave',
    }, parallels)).toEqual({ officialParallel: 'Blue RayWave Refractor', printRun: '/150' })

    expect(matchOfficialParallel({
      isParallel: false,
      isNumbered: false,
      serial: null,
      isAuto: false,
      color: null,
      refractorPattern: null,
    }, parallels)).toEqual({ officialParallel: null, printRun: null })
  })
})
