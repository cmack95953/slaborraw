import { CHROME_FOOTBALL_2025, CHROME_FOOTBALL_2026 } from './chromeFootballChecklists'
import { callGrok, extractJson } from './xai'

export interface LockedSet {
  year: string
  manufacturer: string
  setName: string
  sport: string
  label: string
}

export interface ChecklistCard {
  cardNumber: string
  playerOrPokemon: string
}

function normalize(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

function localChecklist(set: LockedSet): ChecklistCard[] | null {
  const hay = `${set.year} ${set.manufacturer} ${set.setName} ${set.label} ${set.sport}`.toLowerCase()
  if (!hay.includes('chrome') || !(hay.includes('football') || set.sport === 'Football')) return null
  const source = set.year === '2025' ? CHROME_FOOTBALL_2025 : set.year === '2026' ? CHROME_FOOTBALL_2026 : null
  if (!source) return null
  return Object.entries(source).map(([cardNumber, playerOrPokemon]) => ({ cardNumber, playerOrPokemon }))
}

export async function loadSetChecklist(
  set: LockedSet,
  env: { SLABORRAW_KV?: KVNamespace; XAI_API_KEY?: string; RESEARCH_MODEL?: string; MODEL?: string },
  options?: { cacheOnly?: boolean },
): Promise<ChecklistCard[]> {
  const local = localChecklist(set)
  if (local?.length) return local
  const key = `checklist:v1:${set.year}|${set.manufacturer}|${set.setName}|${set.sport}`.toLowerCase()
  const cached = env.SLABORRAW_KV ? await env.SLABORRAW_KV.get(key) : null
  if (cached) return JSON.parse(cached) as ChecklistCard[]
  if (options?.cacheOnly || !env.XAI_API_KEY) return []
  try {
    const result = await callGrok({
      apiKey: env.XAI_API_KEY,
      model: env.RESEARCH_MODEL || env.MODEL || 'grok-4.20-0309-non-reasoning',
      search: true,
      system: 'Return the base checklist for this set. JSON only: {"cards":[{"cardNumber":"100","playerOrPokemon":"Name"}]}. Do not invent cards.',
      text: `${set.year} ${set.manufacturer} ${set.setName} ${set.sport} checklist`,
      format: {
        name: 'set_checklist',
        schema: {
          type: 'object',
          additionalProperties: false,
          required: ['cards'],
          properties: {
            cards: {
              type: 'array',
              items: {
                type: 'object',
                additionalProperties: false,
                required: ['cardNumber', 'playerOrPokemon'],
                properties: { cardNumber: { type: 'string' }, playerOrPokemon: { type: 'string' } },
              },
            },
          },
        },
      },
    })
    const parsed = JSON.parse(extractJson(result.text) || '{}') as { cards?: ChecklistCard[] }
    const cards = (parsed.cards ?? []).filter((card) => card.cardNumber && card.playerOrPokemon)
    if (env.SLABORRAW_KV && cards.length) await env.SLABORRAW_KV.put(key, JSON.stringify(cards), { expirationTtl: 60 * 60 * 24 * 30 })
    return cards
  } catch {
    return []
  }
}

function playerMatches(card: ChecklistCard, name: string): boolean {
  const cardName = normalize(card.playerOrPokemon)
  return Boolean(name) && (cardName === name || cardName.includes(name) || name.includes(cardName))
}

function isBaseNumber(cardNumber: string): boolean {
  return /^\d+$/.test(cardNumber.replace(/^#/, '').trim())
}

export function snapChecklistCard(
  checklist: ChecklistCard[],
  player: string,
  cardNumber: string,
  subsetInsert?: string | null,
): ChecklistCard | null {
  const name = normalize(player)
  const number = cardNumber.replace(/^#/, '').trim()
  const wantsInsert = Boolean(subsetInsert && !/^base$/i.test(subsetInsert))
  if (number) {
    const byNumber = checklist.find((card) => card.cardNumber.replace(/^#/, '') === number)
    if (byNumber && !name) return byNumber
    if (byNumber && name && playerMatches(byNumber, name)) return byNumber
  }
  if (!name) return null
  const matches = checklist.filter((card) => playerMatches(card, name))
  if (!matches.length) return null
  const base = matches.filter((card) => isBaseNumber(card.cardNumber))
  if (!wantsInsert && base.length === 1) return base[0]!
  if (!wantsInsert && base.length > 1 && number) {
    const numbered = base.find((card) => card.cardNumber.replace(/^#/, '') === number)
    if (numbered) return numbered
  }
  if (matches.length === 1) return matches[0]!
  return null
}
