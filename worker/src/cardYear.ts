import { CHROME_FOOTBALL_2025, CHROME_FOOTBALL_2026 } from './chromeFootballChecklists'

export interface YearCard {
  year?: string
  manufacturer?: string
  setName?: string
  cardNumber?: string
  playerOrPokemon?: string
  sportOrCategory?: string
  isRookie?: boolean
}

function normalize(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

function checklistYear(card: YearCard): string | null {
  const set = `${card.manufacturer ?? ''} ${card.setName ?? ''}`.toLowerCase()
  if (!set.includes('chrome')) return null
  if (card.sportOrCategory && card.sportOrCategory !== 'Football') return null
  const number = (card.cardNumber ?? '').replace(/^#/, '').trim()
  const player = normalize(card.playerOrPokemon ?? '')
  if (!number || !player) return null
  const y2026 = CHROME_FOOTBALL_2026[number]
  const y2025 = CHROME_FOOTBALL_2025[number]
  const match2026 = y2026 && normalize(y2026) === player
  const match2025 = y2025 && normalize(y2025) === player
  if (match2026 && !match2025) return '2026'
  if (match2025 && !match2026) return '2025'
  return null
}

export function correctCardYear<T extends YearCard>(card: T): T {
  const year = checklistYear(card)
  if (!year) return card
  const rookieNumber = Number((card.cardNumber ?? '').replace(/^#/, ''))
  const isRookie = year === '2026' ? rookieNumber >= 301 && rookieNumber <= 400 : card.isRookie
  return { ...card, year, isRookie }
}
