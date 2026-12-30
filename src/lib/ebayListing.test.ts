import { describe, expect, it } from 'vitest'
import { listingPrice, listingTitle, ungradedConditionId } from './ebayListing'
import type { CardIdentification } from '../types'

const beck: CardIdentification = {
  year: '2024',
  manufacturer: 'Topps',
  setName: 'Bowman University Best',
  subsetInsert: null,
  cardNumber: '4',
  playerOrPokemon: 'Carson Beck',
  officialParallel: 'Orange Refractor',
  printRun: '/25',
  sportOrCategory: 'Football',
  language: 'English',
  rarityArtType: null,
  isRookie: true,
  confidence: 'high',
  alternatives: [],
  slabbed: false,
  grader: null,
  grade: null,
  certNumber: null,
  isAuto: true,
}

describe('eBay listing draft', () => {
  it('builds a title of 80 characters or fewer', () => {
    const title = listingTitle(beck)
    expect(title.length).toBeLessThanOrEqual(80)
    expect(title).toContain('Carson Beck')
    expect(title).toContain('Auto')
    expect(title).toContain('/25')
  })

  it('prices slightly above the raw median', () => {
    expect(listingPrice(40)).toBe(42)
  })

  it('maps lightly played CCG cards to the eBay descriptor', () => {
    expect(ungradedConditionId('lp', '183454')).toBe('400015')
    expect(ungradedConditionId('lp', '261328')).toBe('400011')
  })
})
