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
  const missingNumber = !evidence.cardNumber.trim() && !verification.cardNumber.trim()
  const conflict = uniformConflictsWithSet(evidence, verification.setName, verification.subsetInsert)
  const confirmed = verification.checklistConfirmed && Boolean(verification.cardNumber.trim()) && verification.parallelConfirmed
  if (conflict) {
    return {
      setConfidence: 'low',
      needsBack: true,
      rejected: true,
      reason: 'The uniform is a pro team, so a college set cannot be right. Scan the back for the card number, set, and year.',
    }
  }
  if (missingNumber || !confirmed) {
    return {
      setConfidence: confirmed ? 'medium' : verification.setConfidence === 'high' ? 'medium' : verification.setConfidence,
      needsBack: true,
      rejected: false,
      reason: missingNumber
        ? 'The card number is not visible. Scan the back for the card number, set, and year.'
        : 'The set is not confirmed by a checklist yet. Scan the back for the card number, set, and year.',
    }
  }
  return { setConfidence: 'high', needsBack: false, rejected: false, reason: null }
}

export function applySetDecision(evidence: SetEvidence, verification: SetVerification, imageCount: number) {
  const decision = decideSetConfidence(evidence, verification)
  const candidates = verification.candidateSets
    .filter((candidate) => !uniformConflictsWithSet(evidence, candidate.setName, candidate.subsetInsert))
    .slice(0, 3)
  return {
    ...decision,
    needsBack: decision.needsBack && imageCount < 2,
    needsPick: decision.setConfidence !== 'high' && imageCount >= 2,
    candidateSets: candidates,
    setName: decision.rejected ? '' : verification.setName,
  }
}
