import { describe, expect, it } from 'vitest'
import type { CardIdentification } from '../types'
import { cardLadderUrl, ebaySoldUrl, gradeQuery, tightCardQuery } from './searchLinks'

const card: CardIdentification = {
  year: '2023-24',
  manufacturer: 'Pokemon',
  setName: 'Obsidian Flames',
  subsetInsert: null,
  cardNumber: '223/197',
  playerOrPokemon: 'Charizard ex',
  officialParallel: null,
  printRun: null,
  sportOrCategory: 'Pokemon',
  language: 'English',
  rarityArtType: 'Special Illustration Rare',
  isRookie: false,
  confidence: 'high',
  alternatives: [],
  slabbed: false,
  grader: null,
  grade: null,
  certNumber: null,
}

describe('sale search links', () => {
  it('builds a short query and skips empty fields', () => {
    expect(tightCardQuery(card)).toBe('2023 Obsidian Flames Charizard ex 223/197')
  })

  it('adds Auto to every search when the card is an autograph', () => {
    const auto = { ...card, playerOrPokemon: 'Carson Beck', setName: 'Bowman University Best', officialParallel: 'Orange Refractor', printRun: '/25', isAuto: true }
    expect(tightCardQuery(auto)).toContain('Auto')
    expect(gradeQuery(auto, 'raw')).toContain('Auto')
    expect(gradeQuery(auto, 'psa9')).toContain('Auto')
    expect(gradeQuery(auto, 'psa10')).toContain('Auto')
  })

  it('adds grade terms and raw exclusions', () => {
    expect(gradeQuery(card, 'psa10')).toContain('PSA 10')
    expect(gradeQuery(card, 'raw')).toContain('-PSA -BGS -SGC -CGC')
  })

  it('builds eBay sold and Card Ladder URLs', () => {
    const ebay = ebaySoldUrl('Charizard PSA 10')
    expect(ebay).toContain('LH_Sold=1')
    expect(ebay).toContain('LH_Complete=1')
    expect(ebay).toContain('_sop=13')
    expect(cardLadderUrl('Charizard PSA 10')).toBe(
      'https://app.cardladder.com/search?query=Charizard%20PSA%2010',
    )
  })
})
