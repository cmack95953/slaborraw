import type { ChecklistHit, SetSuggestion } from './api'
import { formatPsaEntryString, formatPsaManualFields } from './psaFormatter'
import type { CardAnalysis, CardIdentification, SportOrCategory } from '../types'

export interface ManualLookupFields {
  setQuery: string
  player: string
  cardNumber: string
  picked: SetSuggestion | null
}

const SPORTS: SportOrCategory[] = ['Baseball', 'Football', 'Basketball', 'Hockey', 'Soccer', 'Pokemon', 'Other']

export function manualLookupError(fields: ManualLookupFields): string | null {
  if (!fields.setQuery.trim()) return 'Enter a set.'
  if (!fields.player.trim()) return 'Enter a player or Pokémon.'
  if (!fields.cardNumber.trim()) return 'Enter a card number.'
  return null
}

export function identificationFromManualLookup(
  fields: ManualLookupFields,
  checklist: ChecklistHit | null,
): CardIdentification {
  const picked = fields.picked
  const year = picked?.year || fields.setQuery.match(/\b(19|20)\d{2}\b/)?.[0] || ''
  const manufacturer = picked?.manufacturer || ''
  const setName = picked?.setName || fields.setQuery.trim()
  const sport = SPORTS.includes(picked?.sport as SportOrCategory) ? (picked?.sport as SportOrCategory) : 'Other'
  const hit = checklist
  return {
    year,
    manufacturer,
    setName,
    subsetInsert: hit?.subsetInsert ?? null,
    cardNumber: (hit?.cardNumber || fields.cardNumber).replace(/^#/, '').trim(),
    playerOrPokemon: hit?.playerOrPokemon || fields.player.trim(),
    officialParallel: null,
    printRun: null,
    sportOrCategory: sport,
    language: sport === 'Pokemon' ? 'English' : null,
    rarityArtType: null,
    isRookie: false,
    confidence: 'high',
    alternatives: [],
    slabbed: false,
    grader: null,
    grade: null,
    certNumber: null,
    isAuto: false,
    autoType: null,
    isRelic: false,
    relicType: null,
    serial: null,
    variants: hit?.parallels ?? [],
    needsBack: false,
    backReason: null,
    setConfidence: 'high',
    verificationSources: ['manual'],
    team: '',
    uniformLevel: 'unknown',
    candidateSets: [],
    manualVerified: true,
  }
}

export function analysisFromManualLookup(
  identification: CardIdentification,
  comps: CardAnalysis['comps'],
): CardAnalysis {
  return {
    identification,
    psaEntryString: formatPsaEntryString(identification),
    psaManual: formatPsaManualFields(identification),
    comps,
  }
}

export function manualLookupQuery(fields: ManualLookupFields): string {
  return [fields.setQuery.trim(), fields.player.trim(), fields.cardNumber.trim() ? `#${fields.cardNumber.trim().replace(/^#/, '')}` : '']
    .filter(Boolean)
    .join(' ')
}
