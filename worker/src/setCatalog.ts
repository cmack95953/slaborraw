export interface SetSuggestion {
  label: string
  year: string
  manufacturer: string
  setName: string
  sport: string
}

const YEARS = ['2026', '2025', '2024', '2023', '2022', '2021', '2020']

const LINES: Array<{ manufacturer: string; setName: string; sport: string }> = [
  { manufacturer: 'Topps', setName: 'Series 1', sport: 'Baseball' },
  { manufacturer: 'Topps', setName: 'Series 2', sport: 'Baseball' },
  { manufacturer: 'Topps', setName: 'Update', sport: 'Baseball' },
  { manufacturer: 'Topps', setName: 'Chrome', sport: 'Baseball' },
  { manufacturer: 'Topps', setName: 'Chrome Update', sport: 'Baseball' },
  { manufacturer: 'Topps', setName: 'Heritage', sport: 'Baseball' },
  { manufacturer: 'Topps', setName: 'Finest', sport: 'Baseball' },
  { manufacturer: 'Topps', setName: 'Stadium Club', sport: 'Baseball' },
  { manufacturer: 'Topps', setName: 'Allen & Ginter', sport: 'Baseball' },
  { manufacturer: 'Bowman', setName: 'Baseball', sport: 'Baseball' },
  { manufacturer: 'Bowman', setName: 'Chrome', sport: 'Baseball' },
  { manufacturer: 'Bowman', setName: 'Draft', sport: 'Baseball' },
  { manufacturer: 'Bowman', setName: 'Chrome Draft', sport: 'Baseball' },
  { manufacturer: 'Topps', setName: 'Chrome', sport: 'Football' },
  { manufacturer: 'Topps', setName: 'Chrome Sapphire', sport: 'Football' },
  { manufacturer: 'Bowman', setName: 'Chrome', sport: 'Football' },
  { manufacturer: 'Bowman', setName: 'University', sport: 'Football' },
  { manufacturer: 'Bowman', setName: 'University Chrome', sport: 'Football' },
  { manufacturer: 'Bowman', setName: 'University Best', sport: 'Football' },
  { manufacturer: 'Panini', setName: 'Prizm', sport: 'Football' },
  { manufacturer: 'Panini', setName: 'Donruss', sport: 'Football' },
  { manufacturer: 'Panini', setName: 'Donruss Optic', sport: 'Football' },
  { manufacturer: 'Panini', setName: 'Select', sport: 'Football' },
  { manufacturer: 'Panini', setName: 'Mosaic', sport: 'Football' },
  { manufacturer: 'Panini', setName: 'Contenders', sport: 'Football' },
  { manufacturer: 'Panini', setName: 'National Treasures', sport: 'Football' },
  { manufacturer: 'Topps', setName: 'Football', sport: 'Football' },
  { manufacturer: 'Bowman', setName: 'Football', sport: 'Football' },
  { manufacturer: 'Bowman', setName: 'Draft', sport: 'Football' },
  { manufacturer: 'Bowman', setName: 'University', sport: 'Basketball' },
  { manufacturer: 'Bowman', setName: 'University Chrome', sport: 'Basketball' },
  { manufacturer: 'Bowman', setName: 'Chrome', sport: 'Basketball' },
  { manufacturer: 'Bowman', setName: 'Basketball', sport: 'Basketball' },
  { manufacturer: 'Bowman', setName: 'Draft', sport: 'Basketball' },
  { manufacturer: 'Topps', setName: 'Basketball', sport: 'Basketball' },
  { manufacturer: 'Topps', setName: 'Chrome', sport: 'Basketball' },
  { manufacturer: 'Panini', setName: 'Prizm', sport: 'Basketball' },
  { manufacturer: 'Panini', setName: 'Donruss', sport: 'Basketball' },
  { manufacturer: 'Panini', setName: 'Donruss Optic', sport: 'Basketball' },
  { manufacturer: 'Panini', setName: 'Select', sport: 'Basketball' },
  { manufacturer: 'Panini', setName: 'Mosaic', sport: 'Basketball' },
  { manufacturer: 'Panini', setName: 'Hoops', sport: 'Basketball' },
  { manufacturer: 'Panini', setName: 'Contenders', sport: 'Basketball' },
  { manufacturer: 'Panini', setName: 'National Treasures', sport: 'Basketball' },
  { manufacturer: 'Upper Deck', setName: 'Series 1', sport: 'Hockey' },
  { manufacturer: 'Upper Deck', setName: 'Series 2', sport: 'Hockey' },
  { manufacturer: 'Upper Deck', setName: 'SP Authentic', sport: 'Hockey' },
  { manufacturer: 'O-Pee-Chee', setName: 'Hockey', sport: 'Hockey' },
  { manufacturer: 'Topps', setName: 'Chrome', sport: 'Soccer' },
  { manufacturer: 'Topps', setName: 'Soccer', sport: 'Soccer' },
  { manufacturer: 'Panini', setName: 'Prizm', sport: 'Soccer' },
  { manufacturer: 'Panini', setName: 'Select', sport: 'Soccer' },
  { manufacturer: 'Panini', setName: 'Mosaic', sport: 'Soccer' },
  { manufacturer: 'Panini', setName: 'Donruss', sport: 'Soccer' },
  { manufacturer: 'Topps', setName: 'Chrome', sport: 'Hockey' },
  { manufacturer: 'Upper Deck', setName: 'Credentials', sport: 'Hockey' },
  { manufacturer: 'Leaf', setName: 'Metal', sport: 'Other' },
]

const POKEMON = [
  'Scarlet & Violet', 'Paldea Evolved', 'Obsidian Flames', '151', 'Paradox Rift', 'Paldean Fates',
  'Temporal Forces', 'Twilight Masquerade', 'Shrouded Fable', 'Stellar Crown', 'Surging Sparks',
  'Prismatic Evolutions', 'Journey Together', 'Destined Rivals', 'Black Bolt', 'White Flare',
]
const ONE_PIECE = ['Romance Dawn', 'Paramount War', 'Pillars of Strength', 'Kingdoms of Intrigue', 'Awakening of the New Era', 'Wings of the Captain', '500 Years in the Future', 'Two Legends', 'Emperors in the New World', 'Royal Blood', 'A Fist of Divine Speed']
const LORCANA = ['The First Chapter', 'Rise of the Floodborn', 'Into the Inklands', 'Ursula\'s Return', 'Shimmering Skies', 'Azurite Sea', 'Archazia\'s Island', 'Reign of Jafar', 'Fabled']

function labelFor(year: string, manufacturer: string, setName: string, sport: string): string {
  const sportBit = sport === 'Pokemon' || sport === 'Other' ? '' : ` ${sport}`
  return `${year} ${manufacturer} ${setName}${sportBit}`.replace(/\s+/g, ' ').trim()
}

export const SET_CATALOG: SetSuggestion[] = [
  ...YEARS.flatMap((year) => LINES.map((line) => ({
    label: labelFor(year, line.manufacturer, line.setName, line.sport),
    year,
    manufacturer: line.manufacturer,
    setName: line.setName,
    sport: line.sport,
  }))),
  ...POKEMON.map((setName, index) => ({
    label: `${2023 + Math.min(index, 3)} Pokemon ${setName}`,
    year: String(2023 + Math.min(Math.floor(index / 4), 3)),
    manufacturer: 'Pokemon',
    setName,
    sport: 'Pokemon',
  })),
  ...ONE_PIECE.map((setName) => ({
    label: `One Piece ${setName}`,
    year: '',
    manufacturer: 'Bandai',
    setName,
    sport: 'Other',
  })),
  ...LORCANA.map((setName) => ({
    label: `Lorcana ${setName}`,
    year: '',
    manufacturer: 'Ravensburger',
    setName,
    sport: 'Other',
  })),
]

const SPORT_PREFIXES: Array<{ sport: string; words: string[] }> = [
  { sport: 'Basketball', words: ['basketball', 'basketbal', 'basket', 'bask'] },
  { sport: 'Baseball', words: ['baseball', 'basebal'] },
  { sport: 'Football', words: ['football', 'footbal', 'foot'] },
  { sport: 'Hockey', words: ['hockey', 'hock'] },
  { sport: 'Soccer', words: ['soccer', 'socc'] },
  { sport: 'Pokemon', words: ['pokemon', 'pokémon', 'poke'] },
]

export function sportsNamedInQuery(query: string): string[] {
  const tokens = query.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
  const sports = new Set<string>()
  for (const token of tokens) {
    if (token === 'bas' || token === 'base') {
      sports.add('Baseball')
      sports.add('Basketball')
      continue
    }
    for (const entry of SPORT_PREFIXES) {
      if (entry.words.some((word) => word.startsWith(token) || token.startsWith(word))) sports.add(entry.sport)
    }
  }
  return [...sports]
}

function tokenMatches(hay: string, token: string): boolean {
  if (hay.includes(token)) return true
  return hay.split(/[^a-z0-9]+/).some((word) => word.startsWith(token))
}

export function rankSets(
  query: string,
  context: { sport?: string; year?: string; player?: string },
  catalog: SetSuggestion[] = SET_CATALOG,
): SetSuggestion[] {
  const tokens = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (!tokens.length) return []
  const typedSports = sportsNamedInQuery(query)
  const sportTokens = new Set(
    tokens.filter((token) => sportsNamedInQuery(token).length > 0 || token === 'bas' || token === 'base'),
  )
  return catalog
    .map((item) => {
      const hay = `${item.label} ${item.manufacturer} ${item.setName} ${item.sport}`.toLowerCase()
      const required = tokens.filter((token) => !sportTokens.has(token))
      if (!required.every((token) => tokenMatches(hay, token))) return null
      if (typedSports.length && !typedSports.includes(item.sport)) return null
      let score = 10
      if (typedSports.includes(item.sport)) score += 12
      else if (!typedSports.length && context.sport && item.sport.toLowerCase() === context.sport.toLowerCase()) score += 8
      if (context.year && item.year === context.year) score += 5
      if (tokens.includes(item.year)) score += 4
      return { item, score }
    })
    .filter((row): row is { item: SetSuggestion; score: number } => Boolean(row))
    .sort((a, b) => b.score - a.score || a.item.label.localeCompare(b.item.label))
    .slice(0, 8)
    .map((row) => row.item)
}
