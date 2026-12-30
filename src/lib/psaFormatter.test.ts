import { describe, expect, it } from 'vitest'
import type { CardIdentification } from '../types'
import {
  formatBrandSet,
  formatPsaEntryString,
  formatPsaManualFields,
  normalizePrintRun,
  normalizeYear,
  stripIndividualSerial,
} from './psaFormatter'

const base: CardIdentification = {
  year: '2021-22',
  manufacturer: 'Topps',
  setName: 'Chrome Football',
  subsetInsert: null,
  cardNumber: '150',
  playerOrPokemon: "Ja'Marr Chase",
  officialParallel: 'Orange',
  printRun: '01/50',
  sportOrCategory: 'Football',
  language: 'English',
  rarityArtType: null,
  isRookie: false,
  confidence: 'high',
  alternatives: [],
  slabbed: false,
  grader: null,
  grade: null,
  certNumber: null,
}

describe('normalizeYear', () => {
  it('drops the second year on multi-year sets', () => {
    expect(normalizeYear('2021-22')).toBe('2021')
    expect(normalizeYear('2021-2022')).toBe('2021')
    expect(normalizeYear('2021/22')).toBe('2021')
    expect(normalizeYear('2026')).toBe('2026')
  })
})

describe('normalizePrintRun', () => {
  it('keeps only the print run, never the individual serial', () => {
    expect(normalizePrintRun('01/50')).toBe('/50')
    expect(normalizePrintRun('1/50')).toBe('/50')
    expect(normalizePrintRun('/25')).toBe('/25')
    expect(normalizePrintRun('10')).toBe('/10')
  })
})

describe('flagship sport names', () => {
  it('drops the sport on flagship sets', () => {
    expect(formatBrandSet({ ...base, year: '2026', setName: 'Topps Chrome Football' })).toBe('Topps Chrome')
    expect(formatBrandSet({ ...base, manufacturer: 'Panini', setName: 'Prizm Basketball' })).toBe('Panini Prizm')
  })

  it('keeps insert names that are not flagship sport suffixes', () => {
    expect(
      formatBrandSet({
        ...base,
        setName: 'Chrome',
        subsetInsert: 'Chrome Rookies Etch Variation',
      }),
    ).toBe('Topps Chrome')
  })
})

describe('formatPsaEntryString', () => {
  it('builds a PSA catalog-style string', () => {
    expect(formatPsaEntryString(base)).toBe("2021 Topps Chrome #150 Ja'Marr Chase Orange /50")
  })

  it('strips individual serials from free text', () => {
    expect(stripIndividualSerial('Orange 01/50')).toBe('Orange /50')
    expect(stripIndividualSerial('Charizard ex 223/197')).toBe('Charizard ex 223/197')
  })

  it('adds Auto to the PSA variety for an autograph', () => {
    expect(formatPsaEntryString({ ...base, officialParallel: 'Orange Refractor', isAuto: true })).toContain('Auto')
    expect(formatPsaManualFields({ ...base, officialParallel: 'Orange Refractor', isAuto: true }).playerVariety).toContain('Auto')
  })

  it('fills PSA manual entry fields', () => {
    expect(formatPsaManualFields(base)).toEqual({
      year: '2021',
      brandSet: 'Topps Chrome',
      cardNumber: '150',
      playerVariety: "Ja'Marr Chase Orange",
      serialNumberedTo: '50',
    })
  })
})

describe('Pokemon formatting', () => {
  it('includes rarity and Japanese language', () => {
    const card: CardIdentification = {
      year: '2023',
      manufacturer: 'Pokemon',
      setName: 'Obsidian Flames',
      subsetInsert: null,
      cardNumber: '223/197',
      playerOrPokemon: 'Charizard ex',
      officialParallel: null,
      printRun: null,
      sportOrCategory: 'Pokemon',
      language: 'Japanese',
      rarityArtType: 'Special Illustration Rare',
      isRookie: false,
      confidence: 'high',
      alternatives: [],
  slabbed: false,
  grader: null,
  grade: null,
  certNumber: null,
    }
    expect(formatPsaEntryString(card)).toBe(
      '2023 Pokemon Obsidian Flames #223/197 Charizard ex Special Illustration Rare Japanese',
    )
  })
})
