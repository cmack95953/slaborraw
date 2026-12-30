import type { CardIdentification, PsaManualFields } from '../types'
import { cleanCardField } from './cardLabel'

const SPORT_SUFFIXES = [
  'Football',
  'Baseball',
  'Basketball',
  'Hockey',
  'Soccer',
  'Golf',
  'Racing',
  'Wrestling',
  'UFC',
  'MMA',
]

/** Flagship products whose PSA catalog name omits the sport. */
const FLAGSHIP_SETS = [
  'topps',
  'topps chrome',
  'topps chrome update',
  'topps update',
  'topps heritage',
  'topps finest',
  'topps stadium club',
  'topps chrome sapphire',
  'bowman',
  'bowman chrome',
  'bowman draft',
  'bowman chrome draft',
  'bowman university',
  'bowman university chrome',
  'panini prizm',
  'prizm',
  'donruss',
  'donruss optic',
  'optic',
  'select',
  'mosaic',
  'contenders',
  'chronicles',
  'score',
  'upper deck',
  'upper deck series 1',
  'upper deck series 2',
  'sp authentic',
  'o-pee-chee',
  'allen & ginter',
  'gypsy queen',
  'topps chrome platinum',
]

export function normalizeYear(year: string): string {
  const trimmed = year.trim()
  const multi = trimmed.match(/^(\d{4})\s*[-/]\s*(\d{2}|\d{4})$/)
  if (multi) return multi[1]
  const leading = trimmed.match(/^(\d{4})/)
  return leading ? leading[1] : trimmed
}

export function normalizePrintRun(printRun: string | null | undefined): string {
  if (!printRun) return ''
  const trimmed = printRun.trim()
  if (!trimmed) return ''
  const serial = trimmed.match(/^(?:\d+\s*\/\s*)?(\d+)$/)
  if (serial) return `/${serial[1]}`
  const slash = trimmed.match(/\/\s*(\d+)\s*$/)
  if (slash) return `/${slash[1]}`
  return trimmed.startsWith('/') ? trimmed : `/${trimmed.replace(/[^\d]/g, '')}`
}

export function stripIndividualSerial(value: string): string {
  // Only strip copy-numbered serials such as 01/50. Keep Pokemon numbers like 223/197.
  return value
    .replace(/\b0\d{1,3}\s*\/\s*(\d{1,5})\b/g, '/$1')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

function stripSportSuffix(setName: string): string {
  let result = setName.trim()
  for (const sport of SPORT_SUFFIXES) {
    const re = new RegExp(`\\s+${sport}$`, 'i')
    if (re.test(result)) {
      result = result.replace(re, '').trim()
      break
    }
  }
  return result
}

function normalizeSetKey(value: string): string {
  return stripSportSuffix(value).toLowerCase().replace(/\s+/g, ' ').trim()
}

function isFlagshipSet(card: CardIdentification): boolean {
  const setKey = normalizeSetKey(card.setName)
  const combined = normalizeSetKey(`${card.manufacturer} ${card.setName}`)
  return FLAGSHIP_SETS.includes(setKey) || FLAGSHIP_SETS.includes(combined)
}

export function formatBrandSet(card: CardIdentification): string {
  const manufacturer = cleanCardField(card.manufacturer)
  let setName = cleanCardField(card.setName)

  if (card.sportOrCategory !== 'Pokemon' && isFlagshipSet(card)) {
    setName = stripSportSuffix(setName)
  }

  if (!manufacturer) return setName
  if (!setName) return manufacturer

  const manuLower = manufacturer.toLowerCase()
  const setLower = setName.toLowerCase()
  if (setLower.startsWith(manuLower)) return setName
  return `${manufacturer} ${setName}`.replace(/\s+/g, ' ').trim()
}

export function formatPlayerVariety(card: CardIdentification): string {
  const parts = [card.playerOrPokemon.trim()]
  if (card.subsetInsert?.trim()) parts.push(card.subsetInsert.trim())
  if (card.officialParallel?.trim()) parts.push(card.officialParallel.trim())
  if (card.isAuto && !parts.some((part) => /\bauto/i.test(part))) parts.push('Auto')
  if (card.isRelic && !parts.some((part) => /\b(patch|relic|memorabilia)\b/i.test(part))) {
    parts.push(card.relicType === 'patch' ? 'Patch' : 'Relic')
  }
  if (card.sportOrCategory === 'Pokemon' && card.rarityArtType?.trim()) {
    const rarity = card.rarityArtType.trim()
    if (!parts.some((p) => p.toLowerCase().includes(rarity.toLowerCase()))) {
      parts.push(rarity)
    }
  }
  if (card.language && card.language.toLowerCase() !== 'english' && card.sportOrCategory === 'Pokemon') {
    parts.push(card.language.trim())
  }
  return stripIndividualSerial(parts.filter(Boolean).join(' '))
}

export function formatPsaManualFields(card: CardIdentification): PsaManualFields {
  const printRun = normalizePrintRun(card.printRun)
  return {
    year: normalizeYear(card.year),
    brandSet: formatBrandSet(card),
    cardNumber: cleanCardField(card.cardNumber).replace(/^#/, '').trim(),
    playerVariety: formatPlayerVariety(card),
    serialNumberedTo: printRun ? printRun.replace(/^\//, '') : '',
  }
}

export function formatPsaEntryString(card: CardIdentification): string {
  const fields = formatPsaManualFields(card)
  const printRun = normalizePrintRun(card.printRun)
  const number = fields.cardNumber ? `#${fields.cardNumber}` : ''
  const chunks = [fields.year, fields.brandSet, number, fields.playerVariety, printRun]
  return chunks.filter(Boolean).join(' ').replace(/\s{2,}/g, ' ').trim()
}
