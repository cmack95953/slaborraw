export interface YearCard {
  year?: string
  manufacturer?: string
  setName?: string
  cardNumber?: string
  playerOrPokemon?: string
  sportOrCategory?: string
  isRookie?: boolean
}

export function correctCardYear<T extends YearCard>(card: T): T {
  const player = (card.playerOrPokemon ?? '').toLowerCase()
  const set = `${card.manufacturer ?? ''} ${card.setName ?? ''}`.toLowerCase()
  const number = (card.cardNumber ?? '').replace(/^#/, '').trim()
  const football = !card.sportOrCategory || card.sportOrCategory === 'Football'
  if (football && player.includes('mason graham') && set.includes('chrome') && number === '70') {
    return { ...card, year: '2026', isRookie: false }
  }
  return card
}
