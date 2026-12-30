import { describe, expect, it } from 'vitest'
import { identifyNeedsBack, scanHeader } from './cardLabel'

describe('card labels', () => {
  it('never renders null or error as a set name', () => {
    expect(scanHeader({ cardNumber: 'null', setName: 'null', officialParallel: null })).toBe('Card details pending · Base')
    expect(scanHeader({ cardNumber: '', setName: 'Error', officialParallel: 'Base' })).toBe('Card details pending · Base')
  })

  it('asks for the back when the front read is incomplete or low confidence', () => {
    expect(identifyNeedsBack({ year: '2024', setName: 'Black & White', cardNumber: '', confidence: 'high' }, 1)).toBe(true)
    expect(identifyNeedsBack({ year: '2024', setName: 'Black & White', cardNumber: '1', confidence: 'low' }, 1)).toBe(true)
    expect(identifyNeedsBack({ year: '2024', setName: 'Black & White', cardNumber: '1', confidence: 'high' }, 1)).toBe(false)
    expect(identifyNeedsBack({ year: '', setName: '', cardNumber: '', confidence: 'low' }, 2)).toBe(false)
  })
})
