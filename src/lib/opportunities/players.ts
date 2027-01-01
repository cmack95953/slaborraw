import { defaultPlayersFor, type OpportunityPlayer, type OpportunitySport } from '../../config/opportunityPlayers'

const STORAGE_KEY = 'slaborraw.opportunityPlayers'

interface PlayerOverrides {
  added: OpportunityPlayer[]
  removed: string[]
}

function readOverrides(): PlayerOverrides {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return { added: [], removed: [] }
    const parsed = JSON.parse(raw) as PlayerOverrides
    return { added: parsed.added ?? [], removed: parsed.removed ?? [] }
  } catch {
    return { added: [], removed: [] }
  }
}

function writeOverrides(overrides: PlayerOverrides) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(overrides))
}

function keyFor(sport: OpportunitySport, name: string): string {
  return `${sport}:${name.trim().toLowerCase()}`
}

export function loadOpportunityPlayers(sport: OpportunitySport): OpportunityPlayer[] {
  const overrides = readOverrides()
  const removed = new Set(overrides.removed)
  const base = defaultPlayersFor(sport).filter((player) => !removed.has(keyFor(sport, player.name)))
  const extra = overrides.added.filter((player) => player.sport === sport && !removed.has(keyFor(sport, player.name)))
  const seen = new Set(base.map((player) => player.name.toLowerCase()))
  return [...extra.filter((player) => !seen.has(player.name.toLowerCase())), ...base]
}

export function addOpportunityPlayer(sport: OpportunitySport, name: string): OpportunityPlayer[] {
  const trimmed = name.trim().replace(/\s+/g, ' ')
  if (trimmed.length < 3) return loadOpportunityPlayers(sport)
  const overrides = readOverrides()
  const key = keyFor(sport, trimmed)
  overrides.removed = overrides.removed.filter((item) => item !== key)
  if (!overrides.added.some((player) => keyFor(player.sport, player.name) === key) && !defaultPlayersFor(sport).some((player) => player.name.toLowerCase() === trimmed.toLowerCase())) {
    overrides.added.unshift({ name: trimmed, sport, role: 'star', priority: 95 })
  }
  writeOverrides(overrides)
  return loadOpportunityPlayers(sport)
}

export function removeOpportunityPlayer(sport: OpportunitySport, name: string): OpportunityPlayer[] {
  const overrides = readOverrides()
  const key = keyFor(sport, name)
  if (!overrides.removed.includes(key)) overrides.removed.push(key)
  overrides.added = overrides.added.filter((player) => keyFor(player.sport, player.name) !== key)
  writeOverrides(overrides)
  return loadOpportunityPlayers(sport)
}
