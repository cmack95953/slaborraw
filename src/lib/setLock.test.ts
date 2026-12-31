import { describe, expect, it } from 'vitest'
import { snapChecklistCard } from '../../worker/src/setChecklist'
import { CHROME_FOOTBALL_2026 } from '../../worker/src/chromeFootballChecklists'

const checklist = Object.entries(CHROME_FOOTBALL_2026).map(([cardNumber, playerOrPokemon]) => ({ cardNumber, playerOrPokemon }))

describe('locked set checklist', () => {
  it('snaps 2026 Topps Chrome Football cards by player or number', () => {
    expect(snapChecklistCard(checklist, 'Amon-Ra St. Brown', '')?.cardNumber).toBe('100')
    expect(snapChecklistCard(checklist, 'Mason Graham', '70')?.playerOrPokemon).toBe('Mason Graham')
    expect(snapChecklistCard(checklist, 'Amon-Ra St. Brown', '100')?.cardNumber).toBe('100')
    expect(snapChecklistCard(checklist, 'Unknown Player', '')).toBeNull()
  })

  it('does not keep a wrong checklist number when the player belongs to another base card', () => {
    expect(snapChecklistCard(checklist, 'Mason Graham', '135')?.cardNumber).toBe('70')
    expect(snapChecklistCard(checklist, 'Mason Graham', '70')?.cardNumber).toBe('70')
    expect(snapChecklistCard([
      { cardNumber: '70', playerOrPokemon: 'Mason Graham' },
      { cardNumber: 'RV-MG', playerOrPokemon: 'Mason Graham' },
    ], 'Mason Graham', '')?.cardNumber).toBe('70')
  })
})
