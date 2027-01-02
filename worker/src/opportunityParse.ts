import { hobbyParallel, normalizePrintRun } from './parallelAlias'
import type { SoldCard } from './soldComps'

export type OpportunitySport = 'NFL' | 'NBA' | 'MLB' | 'Pokemon'
export type ListingFormat = 'auction' | 'bin'
export type CardHold = 'raw' | 'slab'

export interface ParsedGrade {
  slabbed: boolean
  grader: string | null
  grade: string | null
  label: string
}

export interface ParsedListingCard extends SoldCard {
  year: string
  manufacturer: string
  setName: string
  playerOrPokemon: string
  cardNumber: string
  officialParallel: string | null
  printRun: string | null
  sportOrCategory: string
  isAuto: boolean
  isRookie: boolean
  isSerial: boolean
  grade: ParsedGrade
}

const SPORTS_SETS: Array<{ pattern: RegExp; manufacturer: string; setName: string }> = [
  { pattern: /\bnational\s+treasures\b/i, manufacturer: 'Panini', setName: 'National Treasures' },
  { pattern: /\bimmaculate\b/i, manufacturer: 'Panini', setName: 'Immaculate' },
  { pattern: /\bflawless\b/i, manufacturer: 'Panini', setName: 'Flawless' },
  { pattern: /\bcontenders\s+optic\b/i, manufacturer: 'Panini', setName: 'Contenders Optic' },
  { pattern: /\bcontenders\b/i, manufacturer: 'Panini', setName: 'Contenders' },
  { pattern: /\bdonruss\s+optic\b/i, manufacturer: 'Panini', setName: 'Donruss Optic' },
  { pattern: /\boptic\b/i, manufacturer: 'Panini', setName: 'Optic' },
  { pattern: /\bprizm\b/i, manufacturer: 'Panini', setName: 'Prizm' },
  { pattern: /\bselect\b/i, manufacturer: 'Panini', setName: 'Select' },
  { pattern: /\bmosaic\b/i, manufacturer: 'Panini', setName: 'Mosaic' },
  { pattern: /\bspectra\b/i, manufacturer: 'Panini', setName: 'Spectra' },
  { pattern: /\bphoenix\b/i, manufacturer: 'Panini', setName: 'Phoenix' },
  { pattern: /\babsolute\b/i, manufacturer: 'Panini', setName: 'Absolute' },
  { pattern: /\bcertified\b/i, manufacturer: 'Panini', setName: 'Certified' },
  { pattern: /\bhoops\b/i, manufacturer: 'Panini', setName: 'Hoops' },
  { pattern: /\bcourt\s+kings\b/i, manufacturer: 'Panini', setName: 'Court Kings' },
  { pattern: /\bobsidian\b/i, manufacturer: 'Panini', setName: 'Obsidian' },
  { pattern: /\brevolution\b/i, manufacturer: 'Panini', setName: 'Revolution' },
  { pattern: /\bdonruss\b/i, manufacturer: 'Panini', setName: 'Donruss' },
  { pattern: /\bbowman\s+chrome\b/i, manufacturer: 'Bowman', setName: 'Chrome' },
  { pattern: /\bbowman\s+draft\b/i, manufacturer: 'Bowman', setName: 'Draft' },
  { pattern: /\bbowman\b/i, manufacturer: 'Bowman', setName: 'Bowman' },
  { pattern: /\btopps\s+chrome\s+update\b/i, manufacturer: 'Topps', setName: 'Chrome Update' },
  { pattern: /\bchrome\s+update\b/i, manufacturer: 'Topps', setName: 'Chrome Update' },
  { pattern: /\btopps\s+chrome\b/i, manufacturer: 'Topps', setName: 'Chrome' },
  { pattern: /\bchrome\b/i, manufacturer: 'Topps', setName: 'Chrome' },
  { pattern: /\btopps\s+finest\b/i, manufacturer: 'Topps', setName: 'Finest' },
  { pattern: /\bfinest\b/i, manufacturer: 'Topps', setName: 'Finest' },
  { pattern: /\bstadium\s+club\b/i, manufacturer: 'Topps', setName: 'Stadium Club' },
  { pattern: /\bheritage\b/i, manufacturer: 'Topps', setName: 'Heritage' },
  { pattern: /\ballen\s*(?:&|and)\s*ginter\b/i, manufacturer: 'Topps', setName: 'Allen & Ginter' },
  { pattern: /\btopps\s+update\b/i, manufacturer: 'Topps', setName: 'Update' },
  { pattern: /\btopps\s+series\s*2\b/i, manufacturer: 'Topps', setName: 'Series 2' },
  { pattern: /\btopps\s+series\s*1\b/i, manufacturer: 'Topps', setName: 'Series 1' },
  { pattern: /\btopps\b/i, manufacturer: 'Topps', setName: 'Topps' },
  { pattern: /\bupper\s+deck\b/i, manufacturer: 'Upper Deck', setName: 'Upper Deck' },
  { pattern: /\bleaf\b/i, manufacturer: 'Leaf', setName: 'Leaf' },
]

const POKEMON_SETS: Array<{ pattern: RegExp; manufacturer: string; setName: string }> = [
  { pattern: /\bbase\s+set\s*2\b/i, manufacturer: 'Pokemon', setName: 'Base Set 2' },
  { pattern: /\bbase\s+set\b/i, manufacturer: 'Pokemon', setName: 'Base Set' },
  { pattern: /\bjungle\b/i, manufacturer: 'Pokemon', setName: 'Jungle' },
  { pattern: /\bfossil\b/i, manufacturer: 'Pokemon', setName: 'Fossil' },
  { pattern: /\bteam\s+rocket\s+returns\b/i, manufacturer: 'Pokemon', setName: 'EX Team Rocket Returns' },
  { pattern: /\bteam\s+rocket\b/i, manufacturer: 'Pokemon', setName: 'Team Rocket' },
  { pattern: /\bgym\s+heroes\b/i, manufacturer: 'Pokemon', setName: 'Gym Heroes' },
  { pattern: /\bgym\s+challenge\b/i, manufacturer: 'Pokemon', setName: 'Gym Challenge' },
  { pattern: /\bneo\s+genesis\b/i, manufacturer: 'Pokemon', setName: 'Neo Genesis' },
  { pattern: /\bneo\s+discovery\b/i, manufacturer: 'Pokemon', setName: 'Neo Discovery' },
  { pattern: /\bneo\s+revelation\b/i, manufacturer: 'Pokemon', setName: 'Neo Revelation' },
  { pattern: /\bneo\s+destiny\b/i, manufacturer: 'Pokemon', setName: 'Neo Destiny' },
  { pattern: /\blegendary\s+collection\b/i, manufacturer: 'Pokemon', setName: 'Legendary Collection' },
  { pattern: /\bexpedition\b/i, manufacturer: 'Pokemon', setName: 'Expedition' },
  { pattern: /\baquapolis\b/i, manufacturer: 'Pokemon', setName: 'Aquapolis' },
  { pattern: /\bskyridge\b/i, manufacturer: 'Pokemon', setName: 'Skyridge' },
  { pattern: /\bdelta\s+species\b/i, manufacturer: 'Pokemon', setName: 'EX Delta Species' },
  { pattern: /\bdragon\s+frontiers\b/i, manufacturer: 'Pokemon', setName: 'EX Dragon Frontiers' },
  { pattern: /\bpower\s+keepers\b/i, manufacturer: 'Pokemon', setName: 'EX Power Keepers' },
  { pattern: /\bholon\s+phantoms\b/i, manufacturer: 'Pokemon', setName: 'EX Holon Phantoms' },
  { pattern: /\bcrystal\s+guardians\b/i, manufacturer: 'Pokemon', setName: 'EX Crystal Guardians' },
  { pattern: /\bunseen\s+forces\b/i, manufacturer: 'Pokemon', setName: 'EX Unseen Forces' },
  { pattern: /\bdeoxys\b/i, manufacturer: 'Pokemon', setName: 'EX Deoxys' },
  { pattern: /\bhidden\s+legends\b/i, manufacturer: 'Pokemon', setName: 'EX Hidden Legends' },
  { pattern: /\bsandstorm\b/i, manufacturer: 'Pokemon', setName: 'EX Sandstorm' },
  { pattern: /\bfire\s*red\s*(?:&|and)\s*leaf\s*green\b/i, manufacturer: 'Pokemon', setName: 'EX FireRed & LeafGreen' },
  { pattern: /\bdragons\s+exalted\b/i, manufacturer: 'Pokemon', setName: 'Dragons Exalted' },
  { pattern: /\bflashfire\b/i, manufacturer: 'Pokemon', setName: 'XY Flashfire' },
  { pattern: /\bevolutions\b/i, manufacturer: 'Pokemon', setName: 'XY Evolutions' },
  { pattern: /\bteam\s+up\b/i, manufacturer: 'Pokemon', setName: 'Team Up' },
  { pattern: /\bunified\s+minds\b/i, manufacturer: 'Pokemon', setName: 'Unified Minds' },
  { pattern: /\bhidden\s+fates\b/i, manufacturer: 'Pokemon', setName: 'Hidden Fates' },
  { pattern: /\bcosmic\s+eclipse\b/i, manufacturer: 'Pokemon', setName: 'Cosmic Eclipse' },
  { pattern: /\bshining\s+fates\b/i, manufacturer: 'Pokemon', setName: 'Shining Fates' },
  { pattern: /\bevolving\s+skies\b/i, manufacturer: 'Pokemon', setName: 'Evolving Skies' },
  { pattern: /\bcelebrations\b/i, manufacturer: 'Pokemon', setName: 'Celebrations' },
  { pattern: /\bfusion\s+strike\b/i, manufacturer: 'Pokemon', setName: 'Fusion Strike' },
  { pattern: /\bbrilliant\s+stars\b/i, manufacturer: 'Pokemon', setName: 'Brilliant Stars' },
  { pattern: /\bastral\s+radiance\b/i, manufacturer: 'Pokemon', setName: 'Astral Radiance' },
  { pattern: /\blost\s+origin\b/i, manufacturer: 'Pokemon', setName: 'Lost Origin' },
  { pattern: /\bsilver\s+tempest\b/i, manufacturer: 'Pokemon', setName: 'Silver Tempest' },
  { pattern: /\bcrown\s+zenith\b/i, manufacturer: 'Pokemon', setName: 'Crown Zenith' },
  { pattern: /\bpaldea\s+evolved\b/i, manufacturer: 'Pokemon', setName: 'Paldea Evolved' },
  { pattern: /\bobsidian\s+flames\b/i, manufacturer: 'Pokemon', setName: 'Obsidian Flames' },
  { pattern: /\b(?:pokemon\s+|scarlet\s*&\s*violet\s+)?151\b/i, manufacturer: 'Pokemon', setName: '151' },
  { pattern: /\bparadox\s+rift\b/i, manufacturer: 'Pokemon', setName: 'Paradox Rift' },
  { pattern: /\bpaldean\s+fates\b/i, manufacturer: 'Pokemon', setName: 'Paldean Fates' },
  { pattern: /\btemporal\s+forces\b/i, manufacturer: 'Pokemon', setName: 'Temporal Forces' },
  { pattern: /\btwilight\s+masquerade\b/i, manufacturer: 'Pokemon', setName: 'Twilight Masquerade' },
  { pattern: /\bshrouded\s+fable\b/i, manufacturer: 'Pokemon', setName: 'Shrouded Fable' },
  { pattern: /\bstellar\s+crown\b/i, manufacturer: 'Pokemon', setName: 'Stellar Crown' },
  { pattern: /\bsurging\s+sparks\b/i, manufacturer: 'Pokemon', setName: 'Surging Sparks' },
  { pattern: /\bprismatic\s+evolutions\b/i, manufacturer: 'Pokemon', setName: 'Prismatic Evolutions' },
  { pattern: /\bjourney\s+together\b/i, manufacturer: 'Pokemon', setName: 'Journey Together' },
  { pattern: /\bdestined\s+rivals\b/i, manufacturer: 'Pokemon', setName: 'Destined Rivals' },
  { pattern: /\bblack\s+bolt\b/i, manufacturer: 'Pokemon', setName: 'Black Bolt' },
  { pattern: /\bwhite\s+flare\b/i, manufacturer: 'Pokemon', setName: 'White Flare' },
  { pattern: /\bphantasmal\s+flames\b/i, manufacturer: 'Pokemon', setName: 'Phantasmal Flames' },
  { pattern: /\bascended\s+heroes\b/i, manufacturer: 'Pokemon', setName: 'Ascended Heroes' },
  { pattern: /\bmega\s+evolution\b/i, manufacturer: 'Pokemon', setName: 'Mega Evolution' },
  { pattern: /\bblack\s+star\s+promo\b|\bpromo\b/i, manufacturer: 'Pokemon', setName: 'Promo' },
  { pattern: /\bscarlet\s*(?:&|and)\s*violet\b/i, manufacturer: 'Pokemon', setName: 'Scarlet & Violet' },
  { pattern: /\bsword\s*(?:&|and)\s*shield\b/i, manufacturer: 'Pokemon', setName: 'Sword & Shield' },
  { pattern: /\bsun\s*(?:&|and)\s*moon\b/i, manufacturer: 'Pokemon', setName: 'Sun & Moon' },
]

const SPORTS_PARALLELS: Array<{ pattern: RegExp; name: string }> = [
  { pattern: /\bsuperfractor\b/i, name: 'Superfractor' },
  { pattern: /\bblue\s+ray\s*wave\b/i, name: 'Blue RayWave' },
  { pattern: /\bgold\s+ray\s*wave\b/i, name: 'Gold RayWave' },
  { pattern: /\bray\s*wave\b/i, name: 'RayWave' },
  { pattern: /\bx-?fractor\b/i, name: 'X-Fractor' },
  { pattern: /\bgold\s+vinyl\b/i, name: 'Gold Vinyl' },
  { pattern: /\bblack\s+finite\b/i, name: 'Black Finite' },
  { pattern: /\bzebra\b/i, name: 'Zebra' },
  { pattern: /\bcolor\s+blast\b/i, name: 'Color Blast' },
  { pattern: /\bsilver\b/i, name: 'Silver' },
  { pattern: /\bgold\b/i, name: 'Gold' },
  { pattern: /\borange\b/i, name: 'Orange' },
  { pattern: /\bred\b/i, name: 'Red' },
  { pattern: /\bblue\b/i, name: 'Blue' },
  { pattern: /\bgreen\b/i, name: 'Green' },
  { pattern: /\bpurple\b/i, name: 'Purple' },
  { pattern: /\bpink\b/i, name: 'Pink' },
  { pattern: /\bblack\b/i, name: 'Black' },
  { pattern: /\baqua\b/i, name: 'Aqua' },
  { pattern: /\bwhite\b/i, name: 'White' },
  { pattern: /\brefractor\b/i, name: 'Refractor' },
  { pattern: /\bpulsar\b/i, name: 'Pulsar' },
  { pattern: /\bshimmer\b/i, name: 'Shimmer' },
  { pattern: /\bmojo\b/i, name: 'Mojo' },
  { pattern: /\bscope\b/i, name: 'Scope' },
  { pattern: /\bdisco\b/i, name: 'Disco' },
  { pattern: /\bhyper\b/i, name: 'Hyper' },
  { pattern: /\bwave\b/i, name: 'Wave' },
  { pattern: /\bsapphire\b/i, name: 'Sapphire' },
  { pattern: /\bsepia\b/i, name: 'Sepia' },
  { pattern: /\bnegative\b/i, name: 'Negative' },
]

const POKEMON_PARALLELS: Array<{ pattern: RegExp; name: string }> = [
  { pattern: /\bgold\s+star\b|★/i, name: 'Gold Star' },
  { pattern: /\b1st\s+edition\b|\bfirst\s+edition\b/i, name: '1st Edition' },
  { pattern: /\bshadowless\b/i, name: 'Shadowless' },
  { pattern: /\breverse\s+holo\b|\breverse\s+foil\b/i, name: 'Reverse Holo' },
  { pattern: /\bmaster\s+ball\b/i, name: 'Master Ball' },
  { pattern: /\bpoke\s*ball\b/i, name: 'Poke Ball' },
  { pattern: /\bspecial\s+illustration\s+rare\b|\bsir\b/i, name: 'Special Illustration Rare' },
  { pattern: /\billustration\s+rare\b/i, name: 'Illustration Rare' },
  { pattern: /\bhyper\s+rare\b/i, name: 'Hyper Rare' },
  { pattern: /\brainbow\s+rare\b/i, name: 'Rainbow Rare' },
  { pattern: /\balt(?:ernate)?\s+art\b/i, name: 'Alt Art' },
  { pattern: /\bfull\s+art\b/i, name: 'Full Art' },
  { pattern: /\bholo\b/i, name: 'Holo' },
]

export function parseGrade(title: string): ParsedGrade {
  const match = title.match(/\b(PSA|BGS|SGC|CGC|TAG)\s*(\d+(?:\.\d+)?)\b/i)
  if (!match) return { slabbed: false, grader: null, grade: null, label: 'Raw' }
  const grader = match[1]!.toUpperCase()
  const grade = match[2]!
  return { slabbed: true, grader, grade, label: `${grader} ${grade}` }
}

export function parsePrintRun(title: string): string | null {
  if (/\b1\s*\/\s*1\b/.test(title) || /\bone of one\b/i.test(title)) return '1/1'
  const numbered = title.match(/\b(?:serial(?:ed)?|numbered(?:\s+to)?|#)?\s*(\d{1,4})\s*\/\s*(\d{1,4})\b/i)
  if (numbered) {
    const left = Number(numbered[1])
    const right = Number(numbered[2])
    if (right >= 2 && left <= right) return normalizePrintRun(`/${right}`)
  }
  const slash = title.match(/(?:^|[^0-9])\/\s*(\d{1,4})\b/)
  if (slash) return normalizePrintRun(`/${slash[1]}`)
  return null
}

export function parseCardNumber(title: string, sport?: OpportunitySport): string {
  if (sport === 'Pokemon') {
    const slash = title.match(/\b([A-Za-z]{0,4}\d{1,4})\s*\/\s*([A-Za-z]{0,4}\d{2,4})\b/)
    if (slash) return `${slash[1]}/${slash[2]}`
    const promo = title.match(/\b((?:SVP|SM|SWSH|XY|BW|DP|HGSS|GG|TG|RC|SH|SV)\s*-?\s*\d{1,4})\b/i)
    if (promo) return promo[1]!.replace(/\s+/g, '')
  }
  const hash = title.match(/#\s*([A-Za-z0-9]+(?:-[A-Za-z0-9]+)?)/)
  if (hash && !/^\d+\/\d+$/.test(hash[1]!)) return hash[1]!
  return ''
}

export function parseYear(title: string): string {
  const season = title.match(/\b((?:19|20)\d{2})\s*[-/]\s*(\d{2})\b/)
  if (season) return season[1]!
  return title.match(/\b((?:19|20)\d{2})\b/)?.[1] || ''
}

function parseSet(title: string, sport: OpportunitySport): { manufacturer: string; setName: string } | null {
  const list = sport === 'Pokemon' ? POKEMON_SETS : SPORTS_SETS
  for (const set of list) {
    if (set.pattern.test(title)) return { manufacturer: set.manufacturer, setName: set.setName }
  }
  return null
}

function parseParallel(title: string, sport: OpportunitySport): string | null {
  const list = sport === 'Pokemon' ? POKEMON_PARALLELS : SPORTS_PARALLELS
  for (const parallel of list) {
    if (parallel.pattern.test(title)) return sport === 'Pokemon' ? parallel.name : (hobbyParallel(parallel.name) ?? parallel.name)
  }
  return null
}

export function playerInTitle(title: string, player: string): boolean {
  const hay = title.toLowerCase()
  return player
    .toLowerCase()
    .replace(/[^a-z0-9\s.]/g, ' ')
    .split(/\s+/)
    .filter((part) => part.length > 1 && part !== 'jr' && part !== 'jr.')
    .every((part) => hay.includes(part.replace(/\./g, '')))
}

export function parseListingCard(title: string, player: string, sport: OpportunitySport): ParsedListingCard | null {
  if (!playerInTitle(title, player)) return null
  if (/\b(lot|reprint|custom|digital|break|pick your|you pick|proxy|booster box|booster pack|etb|elite trainer|tin|sealed|case|binder|empty)\b/i.test(title)) return null
  const year = parseYear(title)
  const set = parseSet(title, sport)
  if (!set) return null
  if (sport !== 'Pokemon' && !year) return null
  const printRun = sport === 'Pokemon' ? null : parsePrintRun(title)
  const grade = parseGrade(title)
  const isAuto = /\b(auto|autograph|autographed|signed)\b/i.test(title)
  const isRookie = sport !== 'Pokemon' && /\b(rc|rookie)\b/i.test(title)
  return {
    year,
    manufacturer: set.manufacturer,
    setName: set.setName,
    subsetInsert: null,
    playerOrPokemon: player,
    officialParallel: parseParallel(title, sport),
    cardNumber: parseCardNumber(title, sport),
    printRun,
    sportOrCategory: sport === 'NFL' ? 'Football' : sport === 'NBA' ? 'Basketball' : sport === 'MLB' ? 'Baseball' : 'Pokemon',
    isAuto,
    isRookie,
    isSerial: Boolean(printRun),
    isRelic: /\b(relic|patch|jersey|memorabilia)\b/i.test(title),
    grade,
  }
}

export function cardIdentityKey(card: ParsedListingCard): string {
  return [
    card.year,
    card.manufacturer,
    card.setName,
    card.playerOrPokemon,
    card.cardNumber,
    card.officialParallel ?? 'base',
    card.printRun ?? 'unnumbered',
    card.isAuto ? 'auto' : 'noauto',
    card.grade.label,
  ].join('|').toLowerCase()
}

export function exactCardLabel(card: ParsedListingCard): string {
  return [
    card.year,
    card.manufacturer !== 'Pokemon' ? card.manufacturer : '',
    card.setName,
    card.officialParallel,
    card.printRun,
    card.cardNumber ? `#${card.cardNumber}` : '',
    card.isAuto ? 'Auto' : '',
    card.isRookie ? 'RC' : '',
  ].filter(Boolean).join(' ')
}

export function soldGradeArg(card: ParsedListingCard): 'raw' | 'psa9' | 'psa10' | { grader: string; grade: string } {
  if (!card.grade.slabbed) return 'raw'
  if (card.grade.grader === 'PSA' && card.grade.grade === '10') return 'psa10'
  if (card.grade.grader === 'PSA' && card.grade.grade === '9') return 'psa9'
  return { grader: card.grade.grader || 'PSA', grade: card.grade.grade || '' }
}

export function soldSearchGradeSuffix(card: ParsedListingCard): string {
  return card.grade.slabbed ? card.grade.label : ''
}
