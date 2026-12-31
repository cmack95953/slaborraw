const BLANK = /^(null|undefined|error|unknown|n\/a|none|-|—)$/i

export function cleanCardField(value: string | null | undefined): string {
  const text = (value ?? '').trim()
  if (!text || BLANK.test(text)) return ''
  return text
}

export function scanHeader(card: {
  cardNumber?: string | null
  setName?: string | null
  officialParallel?: string | null
  isAuto?: boolean
} | null): string {
  if (!card) return 'Looking up card'
  const number = cleanCardField(card.cardNumber)
  const setName = cleanCardField(card.setName)
  const parallel = cleanCardField(card.officialParallel) || 'Base'
  const left = [number ? `#${number}` : '', setName].filter(Boolean).join(' ')
  return `${left || 'Card details pending'} · ${parallel}${card.isAuto ? ' Auto' : ''}`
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
