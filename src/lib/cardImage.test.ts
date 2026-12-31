import { describe, expect, it } from 'vitest'
import { cardImageTitle, pickEbayImage } from '../../worker/src/cardImage'
import { parseListingTitle } from '../../worker/src/cardSearch'

describe('card image lookup', () => {
  it('builds an exact listing title and picks the matching eBay image', () => {
    expect(cardImageTitle({ year: '2024', set: 'Topps Chrome', player: 'Paul Skenes', number: 'USC88', variant: 'Orange' }))
      .toBe('2024 Topps Chrome Paul Skenes #USC88 Orange')
    const image = pickEbayImage([
      { title: 'Random lot', image: { imageUrl: 'https://img.example/lot.jpg' } },
      { title: '2024 Topps Chrome Paul Skenes #USC88 Orange', image: { imageUrl: 'https://img.example/skenes.jpg' } },
    ], { year: '2024', set: 'Topps Chrome', player: 'Paul Skenes', number: 'USC88' })
    expect(image).toBe('https://img.example/skenes.jpg')
  })

  it('parses year, player, and card number from a listing title', () => {
    const parsed = parseListingTitle('2024 Topps Chrome Paul Skenes #USC88', 'skenes')
    expect(parsed.year).toBe('2024')
    expect(parsed.cardNumber).toBe('USC88')
    expect(parsed.player.toLowerCase()).toContain('skenes')
  })
})
