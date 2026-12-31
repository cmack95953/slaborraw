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

const SETS_KEY = 'slaborraw.sessionSets'
const CUES_KEY = 'slaborraw.cueMappings'

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) as T : fallback
  } catch {
    return fallback
  }
}

export function readSessionSets(): SessionSet[] {
  return readJson<SessionSet[]>(SETS_KEY, [])
}

export function readCueMappings(): CueMapping[] {
  return readJson<CueMapping[]>(CUES_KEY, [])
}

export function rememberSessionSet(card: { year?: string; manufacturer?: string; setName?: string; sportOrCategory?: string }): void {
  if (!card.setName) return
  const next: SessionSet = {
    year: card.year || '',
    manufacturer: card.manufacturer || '',
    setName: card.setName,
    sport: card.sportOrCategory || '',
    label: [card.year, card.manufacturer, card.setName].filter(Boolean).join(' '),
    count: 1,
  }
  const current = readSessionSets()
  const key = `${next.year}|${next.manufacturer}|${next.setName}`.toLowerCase()
  const existing = current.find((item) => `${item.year}|${item.manufacturer}|${item.setName}`.toLowerCase() === key)
  const merged = existing
    ? current.map((item) => item === existing ? { ...item, count: item.count + 1 } : item)
    : [next, ...current]
  localStorage.setItem(SETS_KEY, JSON.stringify(merged.sort((a, b) => b.count - a.count).slice(0, 12)))
}

export function rememberCueMapping(cues: string, card: { year?: string; manufacturer?: string; setName?: string; sportOrCategory?: string }): void {
  const cleaned = cues.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
  if (!cleaned || !card.setName) return
  const mapping: CueMapping = {
    cues: cleaned,
    year: card.year || '',
    manufacturer: card.manufacturer || '',
    setName: card.setName,
    sport: card.sportOrCategory || '',
    label: [card.year, card.manufacturer, card.setName].filter(Boolean).join(' '),
  }
  const current = readCueMappings().filter((item) => item.cues !== cleaned)
  localStorage.setItem(CUES_KEY, JSON.stringify([mapping, ...current].slice(0, 20)))
}
