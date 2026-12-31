import { describe, expect, it } from 'vitest'
import { fullSetName, identifyNeedsBack, needsSetCheck, scanHeader } from './cardLabel'

describe('card labels', () => {
  it('never renders null or error as a set name', () => {
    expect(scanHeader({ cardNumber: 'null', setName: 'null', officialParallel: null })).toBe('Card details pending · Base')
    expect(scanHeader({ cardNumber: '100', setName: 'Chrome', officialParallel: 'Blue Refractor' })).toBe('#100 · Blue Refractor')
    expect(fullSetName({ year: '2026', manufacturer: 'Topps', setName: 'Topps Chrome Football', sportOrCategory: 'Football' })).toBe('2026 Topps Chrome Football')
  })

  it('does not require the back just because the number, set, or year is hidden', () => {
    expect(identifyNeedsBack({ playerOrPokemon: 'Mason Graham', confidence: 'medium', candidateSets: [{}, {}] }, 1)).toBe(false)
    expect(identifyNeedsBack({ playerOrPokemon: 'Mason Graham', confidence: 'high', candidateSets: [] }, 1)).toBe(false)
    expect(identifyNeedsBack({ playerOrPokemon: '', confidence: 'low', candidateSets: [] }, 1)).toBe(true)
    expect(identifyNeedsBack({ playerOrPokemon: 'Mason Graham', confidence: 'low', candidateSets: [{}, {}] }, 1)).toBe(true)
    expect(identifyNeedsBack({ playerOrPokemon: '', confidence: 'low' }, 2)).toBe(false)
  })

  it('marks medium or low confidence cards for a set check', () => {
    expect(needsSetCheck({ analysis: { identification: { confidence: 'high', setConfidence: 'high' } } })).toBe(false)
    expect(needsSetCheck({ analysis: { identification: { confidence: 'medium', setConfidence: 'medium' } } })).toBe(true)
    expect(needsSetCheck({ analysis: { identification: { confidence: 'low', setConfidence: 'low' } } })).toBe(true)
    expect(needsSetCheck({ analysis: { identification: { confidence: 'medium', manualVerified: true } } })).toBe(false)
  })
})
