import { describe, expect, it } from 'vitest'
import { identificationFromManualLookup, manualLookupError } from './manualLookup'

describe('manual lookup', () => {
  it('requires set, player, and card number', () => {
    expect(manualLookupError({ setQuery: '', player: 'Trout', cardNumber: '1', picked: null })).toBe('Enter a set.')
    expect(manualLookupError({ setQuery: '2011 Topps Update', player: '', cardNumber: '1', picked: null })).toBe('Enter a player or Pokémon.')
    expect(manualLookupError({ setQuery: '2011 Topps Update', player: 'Trout', cardNumber: '', picked: null })).toBe('Enter a card number.')
  })

  it('marks the typed set verified without a vision read', () => {
    const identification = identificationFromManualLookup(
      {
        setQuery: '2011 Topps Update Baseball',
        player: 'Mike Trout',
        cardNumber: 'US175',
        picked: { label: '2011 Topps Update Baseball', year: '2011', manufacturer: 'Topps', setName: 'Update', sport: 'Baseball' },
      },
      { cardNumber: 'US175', playerOrPokemon: 'Mike Trout', subsetInsert: null, parallels: [] },
    )
    expect(identification.manualVerified).toBe(true)
    expect(identification.setConfidence).toBe('high')
    expect(identification.year).toBe('2011')
    expect(identification.cardNumber).toBe('US175')
    expect(identification.playerOrPokemon).toBe('Mike Trout')
  })
})
