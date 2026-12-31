export type SetConfidence = 'high' | 'medium' | 'low'
export type UniformLevel = 'pro' | 'college' | 'unknown'

export interface SetEvidence {
  playerOrPokemon: string
  team: string
  uniformLevel: UniformLevel
  brandText: string[]
  designNotes: string
  cardNumber: string
  serial: string | null
  yearText: string
  rcLogo: boolean
  isAuto: boolean
  isRelic: boolean
  visibleSetText: string
  sportOrCategory: string
}

export interface SetCandidate {
  label: string
  year: string
  manufacturer: string
  setName: string
  subsetInsert: string | null
  cardNumber: string
  officialParallel: string | null
  printRun: string | null
}

export interface SetVerification {
  year: string
  manufacturer: string
  setName: string
  subsetInsert: string | null
  cardNumber: string
  officialParallel: string | null
  printRun: string | null
  setConfidence: SetConfidence
  verificationSources: string[]
  checklistConfirmed: boolean
  parallelConfirmed: boolean
  candidateSets: SetCandidate[]
  team: string
  uniformLevel: UniformLevel
}

const COLLEGE_SET = /\b(university|college|ncaa|bowman u\b|bowman university|bowman chrome university)\b/i
const PRO_TEAM = /\b(cardinals|yankees|mets|dodgers|red sox|cubs|braves|astros|phillies|padres|giants|rangers|mariners|orioles|guardians|twins|tigers|royals|white sox|reds|pirates|brewers|rockies|diamondbacks|marlins|nationals|angels|athletics|blue jays|rays|chiefs|bills|bengals|ravens|steelers|browns|texans|colts|jaguars|titans|broncos|raiders|chargers|cowboys|eagles|commanders|giants|49ers|seahawks|rams|saints|falcons|panthers|buccaneers|packers|bears|lions|vikings)\b/i

export function isCollegeSet(setName: string, subsetInsert?: string | null): boolean {
  return COLLEGE_SET.test(`${setName} ${subsetInsert ?? ''}`)
}

export function uniformConflictsWithSet(evidence: Pick<SetEvidence, 'uniformLevel' | 'team'>, setName: string, subsetInsert?: string | null): boolean {
  const pro = evidence.uniformLevel === 'pro' || PRO_TEAM.test(evidence.team)
  return pro && isCollegeSet(setName, subsetInsert)
}

export function decideSetConfidence(
  evidence: SetEvidence,
  verification: SetVerification,
): { setConfidence: SetConfidence; needsBack: boolean; rejected: boolean; reason: string | null } {
  const playerMissing = !evidence.playerOrPokemon.trim()
  const conflict = uniformConflictsWithSet(evidence, verification.setName, verification.subsetInsert)
  const confirmed = verification.checklistConfirmed && Boolean(evidence.playerOrPokemon.trim()) && verification.parallelConfirmed
  const candidates = verification.candidateSets.filter((candidate) => !uniformConflictsWithSet(evidence, candidate.setName, candidate.subsetInsert))
  const ambiguous = (verification.setConfidence === 'low' || playerMissing) && candidates.length >= 2
  if (conflict) {
    return {
      setConfidence: candidates.length === 1 ? 'medium' : 'low',
      needsBack: playerMissing || candidates.length !== 1,
      rejected: true,
      reason: 'The uniform is a pro team, so a college set cannot be right.',
    }
  }
  if (playerMissing) {
    return {
      setConfidence: 'low',
      needsBack: true,
      rejected: false,
      reason: 'The player could not be identified from the front.',
    }
  }
  if (!confirmed) {
    return {
      setConfidence: verification.setConfidence === 'high' ? 'medium' : verification.setConfidence,
      needsBack: ambiguous,
      rejected: false,
      reason: ambiguous ? 'Several sets or years are still plausible.' : null,
    }
  }
  return { setConfidence: verification.cardNumber.trim() || evidence.cardNumber.trim() ? 'high' : 'medium', needsBack: false, rejected: false, reason: null }
}

export function applySetDecision(evidence: SetEvidence, verification: SetVerification, imageCount: number) {
  const decision = decideSetConfidence(evidence, verification)
  const candidates = verification.candidateSets
    .filter((candidate) => !uniformConflictsWithSet(evidence, candidate.setName, candidate.subsetInsert))
    .slice(0, 3)
  const fallback = decision.rejected ? candidates[0] : null
  return {
    ...decision,
    needsBack: decision.needsBack && imageCount < 2,
    needsPick: decision.setConfidence !== 'high' && imageCount >= 2,
    candidateSets: candidates,
    setName: fallback?.setName || (decision.rejected ? '' : verification.setName),
    year: fallback?.year || (decision.rejected ? '' : verification.year),
    manufacturer: fallback?.manufacturer || verification.manufacturer,
  }
}
