import type { OpportunitySport, ParsedListingCard } from './opportunityParse'

export interface CaseHitRule {
  label: string
  pattern: RegExp
  sports: OpportunitySport[]
}

/**
 * Curated list of case-hit inserts, SSPs, and 1-of-1s per sport/product.
 * Matched against the exact listing title & parsed card attributes.
 */
export const CASE_HIT_RULES: CaseHitRule[] = [
  // NFL & NBA (Panini & Topps)
  { label: 'Kaboom', pattern: /\bkaboom\b/i, sports: ['NFL', 'NBA'] },
  { label: 'Downtown', pattern: /\bdowntown\b/i, sports: ['NFL', 'NBA'] },
  { label: 'Uptown', pattern: /\buptowns?\b/i, sports: ['NFL', 'NBA'] },
  { label: 'Color Blast', pattern: /\bcolor\s+blast\b/i, sports: ['NFL', 'NBA'] },
  { label: 'Stained Glass', pattern: /\bstained\s+glass\b/i, sports: ['NFL', 'NBA'] },
  { label: 'Manga', pattern: /\bmanga\b/i, sports: ['NFL', 'NBA'] },
  { label: 'Micro Mosaic', pattern: /\bmicro\s+mosaic\b/i, sports: ['NFL', 'NBA'] },
  { label: 'Razzle Dazzle', pattern: /\brazzle\s+dazzle\b/i, sports: ['NFL', 'NBA'] },
  { label: 'Honeycomb', pattern: /\bhoneycomb\b/i, sports: ['NFL', 'NBA'] },
  { label: 'Genesis', pattern: /\bgenesis\b/i, sports: ['NFL', 'NBA'] },
  { label: 'Zebra', pattern: /\bzebra\b/i, sports: ['NFL', 'NBA'] },
  { label: 'Tiger Stripe', pattern: /\btiger(?:\s+stripe)?\b/i, sports: ['NFL', 'NBA'] },
  { label: 'Elephant', pattern: /\belephant\b/i, sports: ['NFL', 'NBA'] },
  { label: 'Peacock', pattern: /\bpeacock\b/i, sports: ['NFL', 'NBA'] },
  { label: 'Black Finite', pattern: /\bblack\s+finite\b/i, sports: ['NFL', 'NBA'] },
  { label: 'Gold Vinyl', pattern: /\bgold\s+vinyl\b/i, sports: ['NFL', 'NBA'] },
  { label: 'Nebula', pattern: /\bnebula\b/i, sports: ['NFL', 'NBA'] },
  { label: 'Blank Slate', pattern: /\bblank\s+slate\b/i, sports: ['NBA'] },
  { label: 'Aurora', pattern: /\baurora\b/i, sports: ['NBA'] },
  { label: 'Galactic', pattern: /\bgalactic\b/i, sports: ['NFL', 'NBA'] },
  { label: 'Explosive', pattern: /\bexplosive\b/i, sports: ['NFL', 'NBA'] },
  { label: 'Night Moves', pattern: /\bnight\s+moves\b/i, sports: ['NFL', 'NBA'] },
  { label: 'Mythical', pattern: /\bmythical\b/i, sports: ['NFL', 'NBA'] },
  { label: 'White Sparkle', pattern: /\bwhite\s+sparkle\b/i, sports: ['NFL', 'NBA'] },
  { label: 'Snakeskin', pattern: /\bsnakeskin\b/i, sports: ['NFL', 'NBA'] },

  // Cross-sport 1/1 & Topps/Bowman SSPs
  { label: 'Superfractor', pattern: /\bsuperfractor\b/i, sports: ['NFL', 'NBA', 'MLB'] },
  { label: 'Golden Mirror SSP', pattern: /\bgolden\s+mirror\b/i, sports: ['MLB'] },
  { label: 'Home Field Advantage', pattern: /\bhome\s+field\s+advantage\b/i, sports: ['MLB'] },
  { label: 'Heavy Lumber', pattern: /\bheavy\s+lumber\b/i, sports: ['MLB'] },
  { label: 'Radiating Rookies', pattern: /\bradiating\s+rookies\b/i, sports: ['MLB'] },
  { label: 'Bowman Anime', pattern: /\banime\b/i, sports: ['MLB'] },
  { label: 'Hidden Gems', pattern: /\bhidden\s+gems\b/i, sports: ['MLB'] },
  { label: 'Helix', pattern: /\bhelix\b/i, sports: ['MLB'] },
  { label: 'Red Ink Auto', pattern: /\bred\s+ink\b/i, sports: ['MLB'] },
  { label: 'SSP Image Variation', pattern: /\b(?:ssp|super\s+short\s+print|image\s+variation\s+ssp)\b/i, sports: ['NFL', 'NBA', 'MLB'] },

  // Pokemon equivalents (case hits, grail rarities & SSPs)
  { label: 'Gold Star', pattern: /\bgold\s+star\b|★/i, sports: ['Pokemon'] },
  { label: 'Shining', pattern: /\bshining\b/i, sports: ['Pokemon'] },
  { label: 'Crystal', pattern: /\bcrystal\b/i, sports: ['Pokemon'] },
  { label: 'Special Illustration Rare', pattern: /\bspecial\s+illustration\s+rare\b|\bsir\b/i, sports: ['Pokemon'] },
  { label: 'Alt Art', pattern: /\balt(?:ernate)?\s+art\b/i, sports: ['Pokemon'] },
  { label: 'Mega Hyper Rare', pattern: /\bmega\s+hyper\s+rare\b|\bmhr\b/i, sports: ['Pokemon'] },
  { label: 'Hyper / Secret Rare', pattern: /\b(?:hyper\s+rare|secret\s+rare|rainbow\s+rare)\b/i, sports: ['Pokemon'] },
  { label: 'Master Ball', pattern: /\bmaster\s+ball\b/i, sports: ['Pokemon'] },
  { label: '1st Edition / Shadowless', pattern: /\b(?:1st\s+edition|first\s+edition|shadowless)\b/i, sports: ['Pokemon'] },
]

export function detectCaseHit(title: string, card: ParsedListingCard, sport: OpportunitySport): string | null {
  if (sport !== 'Pokemon' && card.printRun === '1/1') return '1/1'
  const hay = `${title} ${card.officialParallel ?? ''}`
  for (const rule of CASE_HIT_RULES) {
    if (!rule.sports.includes(sport)) continue
    if (rule.pattern.test(hay)) return rule.label
  }
  return null
}
