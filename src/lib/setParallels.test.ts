import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { catalogParallels, genericParallels, parallelCacheKey } from '../../worker/src/parallelCatalog'
import { parseChecklistVariants, parseOddsParallels } from '../../worker/src/checklistParse'
import { cardQuery } from '../../worker/src/prompt'

const LEATHER = [
  'Football Leather Refractor',
  'Football Leather Blue Refractor',
  'Football Leather Green Refractor',
  'Football Leather Purple Refractor',
  'Football Leather Gold Refractor',
  'Football Leather White Refractor',
  'Football Leather Orange Refractor',
  'Football Leather Black Refractor',
  'Football Leather Red Refractor',
]

describe('set parallels', () => {
  it('lists Blue RayWave /150 for 2026 Topps Chrome Football', () => {
    const parallels = catalogParallels({
      year: '2026',
      manufacturer: 'Topps',
      setName: 'Chrome',
      sport: 'Football',
    })
    expect(parallels?.some((item) => item.label === 'Blue RayWave Refractor /150')).toBe(true)
    expect(parallels?.some((item) => item.officialParallel === 'Blue RayWave Refractor' && item.printRun === '/150')).toBe(true)
    expect(parallels?.[0]?.label).toBe('Base')
    expect(parallels?.some((item) => item.officialParallel === 'Football Leather Blue Refractor' && item.printRun === '/150')).toBe(true)
  })

  it('includes Leather Refractor and every Leather color for 2026 Topps Chrome Football', () => {
    const catalog = catalogParallels({
      year: '2026',
      manufacturer: 'Topps',
      setName: 'Chrome Football',
      sport: 'Football',
    }) ?? []
    const odds = parseOddsParallels(readFileSync(new URL('../../worker/src/fixtures/chromeFootballOdds.txt', import.meta.url), 'utf8'))
    const checklist = parseChecklistVariants(readFileSync(new URL('../../worker/src/fixtures/chromeFootballChecklist.txt', import.meta.url), 'utf8'))
    for (const name of LEATHER) {
      expect(catalog.some((item) => item.officialParallel === name)).toBe(true)
      expect(odds.some((item) => item.officialParallel === name)).toBe(true)
    }
    expect(odds.some((item) => item.officialParallel === 'Football Leather Blue Refractor' && item.printRun === '/150')).toBe(true)
    expect(checklist.some((item) => item.subsetInsert === 'Base Image Variation')).toBe(true)
    expect(checklist.some((item) => item.subsetInsert === 'Base Variation Autographs')).toBe(true)
    expect(parallelCacheKey({ year: '2026', manufacturer: 'Topps', setName: 'Chrome', sport: 'Football' })).toContain('parallels:v3:')
  })

  it('includes generic fallbacks when the set is unknown', () => {
    expect(genericParallels().some((item) => item.label === 'Base')).toBe(true)
    expect(catalogParallels({ setName: 'Unknown Set' })).toBeNull()
  })

  it('puts the chosen parallel and serial into the comps query', () => {
    expect(cardQuery({
      year: '2026',
      manufacturer: 'Topps',
      setName: 'Chrome',
      playerOrPokemon: 'Mason Graham',
      cardNumber: '70',
      officialParallel: 'Blue RayWave',
      printRun: '/150',
    })).toContain('Blue RayWave')
    expect(cardQuery({
      year: '2026',
      manufacturer: 'Topps',
      setName: 'Chrome',
      playerOrPokemon: 'Mason Graham',
      cardNumber: '70',
      officialParallel: 'Blue RayWave',
      printRun: '/150',
    })).toContain('/150')
  })
})
