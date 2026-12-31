import { SET_CATALOG, type SetSuggestion } from './setCatalog'
import { loadSetChecklist, snapChecklistCard, type ChecklistCard, type LockedSet } from './setChecklist'
import type { CardAnalysis } from './schema'

export interface SessionSet {
  year: string
  manufacturer: string
  setName: string
  sport: string
  label: string
  count: number
}

export interface CueMapping {
  cues: string
  year: string
  manufacturer: string
  setName: string
  sport: string
  label: string
}

export interface ShortlistEvidence {
  playerOrPokemon: string
  team?: string
  brandText?: string[]
  designNotes?: string
  cardNumber?: string
  yearText?: string
  visibleSetText?: string
  sportOrCategory?: string
  rcLogo?: boolean
}

export interface ShortlistMatch {
  set: LockedSet
  card: ChecklistCard
}

function normalize(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

export function cueKey(evidence: ShortlistEvidence): string {
  return normalize([
    ...(evidence.brandText ?? []),
    evidence.designNotes ?? '',
    evidence.sportOrCategory ?? '',
    evidence.rcLogo ? 'rookie' : '',
  ].join(' '))
}

function asLocked(set: { year: string; manufacturer: string; setName: string; sport: string; label?: string }): LockedSet {
  return {
    year: set.year,
    manufacturer: set.manufacturer,
    setName: set.setName,
    sport: set.sport,
    label: set.label || [set.year, set.manufacturer, set.setName, set.sport].filter(Boolean).join(' '),
  }
}

function catalogScore(set: SetSuggestion, evidence: ShortlistEvidence): number {
  const hay = normalize([evidence.visibleSetText, evidence.yearText, evidence.designNotes, ...(evidence.brandText ?? []), evidence.sportOrCategory].filter(Boolean).join(' '))
  let score = 0
  if (evidence.sportOrCategory && evidence.sportOrCategory !== 'Other' && set.sport === evidence.sportOrCategory) score += 4
  if (hay.includes(normalize(set.manufacturer))) score += 3
  if (hay.includes(normalize(set.setName))) score += 3
  if (evidence.yearText && set.year === evidence.yearText.replace(/\D/g, '').slice(0, 4)) score += 5
  if (evidence.visibleSetText && normalize(set.label).includes(normalize(evidence.visibleSetText))) score += 4
  return score
}

export function buildShortlist(
  evidence: ShortlistEvidence,
  sessionSets: SessionSet[] = [],
  cueMappings: CueMapping[] = [],
): LockedSet[] {
  const picked: LockedSet[] = []
  const seen = new Set<string>()
  const add = (set: LockedSet) => {
    const key = `${set.year}|${set.manufacturer}|${set.setName}|${set.sport}`.toLowerCase()
    if (seen.has(key) || picked.length >= 6) return
    seen.add(key)
    picked.push(set)
  }

  const cues = cueKey(evidence)
  const cueTokens = new Set(cues.split(' ').filter(Boolean))
  for (const mapping of cueMappings) {
    const mapped = normalize(mapping.cues).split(' ').filter(Boolean)
    if (mapped.length && mapped.every((token) => cueTokens.has(token))) add(asLocked(mapping))
  }
  for (const set of [...sessionSets].sort((a, b) => b.count - a.count)) add(asLocked(set))

  const ranked = SET_CATALOG
    .map((set) => ({ set, score: catalogScore(set, evidence) }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
  for (const item of ranked) add(asLocked(item.set))

  if (picked.length < 3) {
    for (const set of SET_CATALOG.filter((item) => !evidence.sportOrCategory || evidence.sportOrCategory === 'Other' || item.sport === evidence.sportOrCategory).slice(0, 6)) {
      add(asLocked(set))
    }
  }
  return picked.slice(0, 6)
}

export async function matchShortlist(
  evidence: ShortlistEvidence,
  sets: LockedSet[],
  env: { SLABORRAW_KV?: KVNamespace; XAI_API_KEY?: string; RESEARCH_MODEL?: string; MODEL?: string },
): Promise<ShortlistMatch[]> {
  const exact: ShortlistMatch[] = []
  const corrected: ShortlistMatch[] = []
  const number = (evidence.cardNumber ?? '').replace(/^#/, '').trim()
  for (const set of sets) {
    const checklist = await loadSetChecklist(set, env, { cacheOnly: true })
    if (!checklist.length) continue
    const snapped = snapChecklistCard(checklist, evidence.playerOrPokemon, evidence.cardNumber ?? '')
    if (!snapped) continue
    if (!number || snapped.cardNumber.replace(/^#/, '') === number) exact.push({ set, card: snapped })
    else corrected.push({ set, card: snapped })
  }
  return exact.length ? exact : corrected
}

export function candidateFromMatch(match: ShortlistMatch): NonNullable<CardAnalysis['identification']['candidateSets']>[number] {
  return {
    label: match.set.label,
    year: match.set.year,
    manufacturer: match.set.manufacturer,
    setName: match.set.setName,
    subsetInsert: null,
    cardNumber: match.card.cardNumber,
    officialParallel: null,
    printRun: null,
  }
}

export function exactBackMatch(
  checklist: ChecklistCard[],
  cardNumber: string,
  player: string,
): ChecklistCard | null {
  const number = cardNumber.replace(/^#/, '').trim()
  if (!number) return null
  const byNumber = checklist.find((card) => card.cardNumber.replace(/^#/, '') === number)
  if (!byNumber) return null
  if (player && normalize(byNumber.playerOrPokemon) !== normalize(player) && !normalize(byNumber.playerOrPokemon).includes(normalize(player))) return null
  return byNumber
}
