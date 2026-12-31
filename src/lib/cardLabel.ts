const BLANK = /^(null|undefined|error|unknown|n\/a|none|-|—)$/i
const KNOWN_BRANDS = ['Topps', 'Panini', 'Bowman', 'Upper Deck', 'Leaf', 'Fleer', 'Donruss', 'Score', 'Pokemon', 'Pokémon', 'Wizards of the Coast', 'Nintendo']
const KNOWN_SPORTS = ['Football', 'Baseball', 'Basketball', 'Hockey', 'Soccer', 'Pokemon'] as const

export function cleanCardField(value: string | null | undefined): string {
  const text = (value ?? '').trim()
  if (!text || BLANK.test(text)) return ''
  return text
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function normalizeSetFields(input: {
  year?: string | null
  manufacturer?: string | null
  setName?: string | null
  sportOrCategory?: string | null
}): { year: string; manufacturer: string; setName: string; sportOrCategory: string } {
  let year = cleanCardField(input.year)
  let manufacturer = cleanCardField(input.manufacturer)
  let setName = cleanCardField(input.setName)
  let sport = cleanCardField(input.sportOrCategory)

  // Strip any leading 4-digit years from setName (deduplicating repeated years like "2025 2025 Topps ...")
  const yearMatch = setName.match(/^((?:19|20)\d{2})\b\s*/)
  if (yearMatch) {
    if (!year) year = yearMatch[1]!
    while (/^(?:19|20)\d{2}\b\s*/.test(setName)) {
      setName = setName.replace(/^(?:19|20)\d{2}\b\s*/, '').trim()
    }
  }
  if (year) {
    const leadYear = new RegExp(`^${escapeRegExp(year)}\\b\\s*`, 'i')
    while (leadYear.test(setName)) setName = setName.replace(leadYear, '').trim()
  }

  // Deduplicate manufacturer if repeated inside manufacturer or setName (e.g. "Topps Topps Chrome")
  if (manufacturer) {
    const words = manufacturer.split(/\s+/)
    if (words.length >= 2 && words[0]!.toLowerCase() === words[1]!.toLowerCase()) {
      manufacturer = words.slice(1).join(' ')
    }
    const leadBrand = new RegExp(`^${escapeRegExp(manufacturer)}\\b\\s*`, 'i')
    while (leadBrand.test(setName)) setName = setName.replace(leadBrand, '').trim()
  } else {
    for (const brand of KNOWN_BRANDS) {
      const re = new RegExp(`^${escapeRegExp(brand)}\\b\\s*`, 'i')
      if (re.test(setName)) {
        manufacturer = brand === 'Pokémon' ? 'Pokemon' : brand
        setName = setName.replace(re, '').trim()
        break
      }
    }
  }

  if (!sport || sport === 'Other') {
    for (const candidate of KNOWN_SPORTS) {
      if (new RegExp(`\\b${candidate}\\b`, 'i').test(setName)) {
        sport = candidate
        break
      }
    }
  }

  return {
    year,
    manufacturer,
    setName: setName || cleanCardField(input.setName),
    sportOrCategory: sport || 'Other',
  }
}

export function parseSetInput(
  rawInput: string,
  fallback: { year?: string; manufacturer?: string; setName?: string; sportOrCategory?: string },
): { label: string; year: string; manufacturer: string; setName: string; sport: string } {
  let text = rawInput.trim().replace(/\s+/g, ' ')
  let year = fallback.year || ''
  let manufacturer = ''
  let sport = fallback.sportOrCategory || 'Other'

  const leadYear = text.match(/^((?:19|20)\d{2})\b\s*/)
  if (leadYear) {
    year = leadYear[1]!
    text = text.slice(leadYear[0].length).trim()
    while (/^(?:19|20)\d{2}\b\s*/.test(text)) {
      text = text.replace(/^(?:19|20)\d{2}\b\s*/, '').trim()
    }
  }

  for (const brand of KNOWN_BRANDS) {
    const re = new RegExp(`^${escapeRegExp(brand)}\\b\\s*`, 'i')
    if (re.test(text)) {
      manufacturer = brand === 'Pokémon' ? 'Pokemon' : brand
      while (re.test(text)) text = text.replace(re, '').trim()
      break
    }
  }
  if (!manufacturer) manufacturer = fallback.manufacturer || ''

  for (const candidate of KNOWN_SPORTS) {
    if (new RegExp(`\\b${candidate}\\b`, 'i').test(text)) {
      sport = candidate
      break
    }
  }

  const normalized = normalizeSetFields({
    year,
    manufacturer,
    setName: text || fallback.setName || rawInput.trim(),
    sportOrCategory: sport,
  })
  const label = fullSetName(normalized)
  return {
    label,
    year: normalized.year,
    manufacturer: normalized.manufacturer,
    setName: normalized.setName,
    sport: normalized.sportOrCategory,
  }
}

export function scanHeader(card: {
  cardNumber?: string | null
  setName?: string | null
  officialParallel?: string | null
  isAuto?: boolean
} | null): string {
  if (!card) return 'Looking up card'
  const number = cleanCardField(card.cardNumber)
  const parallel = cleanCardField(card.officialParallel) || 'Base'
  const left = number ? `#${number}` : 'Card details pending'
  return `${left} · ${parallel}${card.isAuto ? ' Auto' : ''}`
}

export function fullSetName(card: {
  year?: string | null
  manufacturer?: string | null
  setName?: string | null
  sportOrCategory?: string | null
} | null): string {
  if (!card) return ''
  const { year, manufacturer, setName, sportOrCategory: sport } = normalizeSetFields(card)
  const parts: string[] = []
  if (year) parts.push(year)
  if (manufacturer) parts.push(manufacturer)
  if (setName) parts.push(setName)
  const base = parts.join(' ').trim()
  if (sport && sport !== 'Other' && !new RegExp(`\\b${escapeRegExp(sport)}\\b`, 'i').test(base)) {
    return `${base} ${sport}`.trim()
  }
  return base
}

export function needsSetCheck(card: {
  analysis?: { identification?: { confidence?: string | null; setConfidence?: string | null; manualVerified?: boolean } | null } | null
  previewIdentification?: { confidence?: string | null; setConfidence?: string | null; manualVerified?: boolean } | null
} | null): boolean {
  const id = card?.analysis?.identification ?? card?.previewIdentification
  if (!id || id.manualVerified) return false
  return id.confidence === 'medium' || id.confidence === 'low' || id.setConfidence === 'low'
}

export function identifyNeedsBack(card: {
  playerOrPokemon?: string | null
  confidence?: string | null
  candidateSets?: Array<unknown> | null
} | null, imageCount: number): boolean {
  if (!card || imageCount >= 2) return false
  if (!cleanCardField(card.playerOrPokemon)) return true
  return card.confidence === 'low' && (card.candidateSets?.length ?? 0) >= 2
}
