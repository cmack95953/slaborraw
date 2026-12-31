import { describe, expect, it } from 'vitest'
import { catalogParallels, genericParallels } from '../../worker/src/parallelCatalog'
import { cardQuery } from '../../worker/src/prompt'

describe('set parallels', () => {
  it('lists Blue RayWave /150 for 2025 Topps Chrome Football', () => {
    const parallels = catalogParallels({
      year: '2025',
      manufacturer: 'Topps',
      setName: 'Chrome',
      sport: 'Football',
    })
    expect(parallels?.some((item) => item.label === 'Blue RayWave /150')).toBe(true)
    expect(parallels?.some((item) => item.officialParallel === 'Blue RayWave' && item.printRun === '/150')).toBe(true)
    expect(parallels?.[0]?.label).toBe('Base')
  })

  it('includes generic fallbacks when the set is unknown', () => {
    expect(genericParallels().some((item) => item.label === 'Base')).toBe(true)
    expect(catalogParallels({ setName: 'Unknown Set' })).toBeNull()
  })

  it('puts the chosen parallel and serial into the comps query', () => {
    expect(cardQuery({
      year: '2025',
      manufacturer: 'Topps',
      setName: 'Chrome',
      playerOrPokemon: 'Mason Graham',
      cardNumber: '70',
      officialParallel: 'Blue RayWave',
      printRun: '/150',
    })).toContain('Blue RayWave')
    expect(cardQuery({
      year: '2025',
      manufacturer: 'Topps',
      setName: 'Chrome',
      playerOrPokemon: 'Mason Graham',
      cardNumber: '70',
      officialParallel: 'Blue RayWave',
      printRun: '/150',
    })).toContain('/150')
  })
})
