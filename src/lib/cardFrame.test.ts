import { describe, expect, it } from 'vitest'
import { CARD_ASPECT, SLAB_ASPECT, coverCrop, fitGuide } from './cardFrame'

describe('scan guide', () => {
  it('uses a 5:7 card outline about 82% of the camera width', () => {
    const guide = fitGuide(390, 560, false)
    expect(guide.width / 390).toBeGreaterThan(0.79)
    expect(guide.width / 390).toBeLessThan(0.86)
    expect(guide.y).toBeGreaterThanOrEqual(56)
    expect(guide.y + guide.height).toBeLessThanOrEqual(560 - 60)
    expect(guide.width / guide.height).toBeCloseTo(CARD_ASPECT, 5)
    expect(guide.x).toBeCloseTo((390 - guide.width) / 2, 5)
  })

  it('uses a taller slab outline', () => {
    const guide = fitGuide(390, 560, true)
    expect(guide.width / guide.height).toBeCloseTo(SLAB_ASPECT, 5)
    expect(guide.width).toBeLessThan(fitGuide(390, 560, false).width)
  })

  it('maps the on-screen outline back onto an object-cover video frame', () => {
    const guide = fitGuide(390, 560, false)
    const crop = coverCrop(1920, 1080, 390, 560, guide, 0)
    const scale = Math.max(390 / 1920, 560 / 1080)
    expect(scale).toBeCloseTo(560 / 1080, 5)
    expect(crop.width).toBeGreaterThan(100)
    expect(crop.height).toBeGreaterThan(crop.width)
    expect(crop.x).toBeGreaterThanOrEqual(0)
    expect(crop.y).toBeGreaterThanOrEqual(0)
    expect(crop.x + crop.width).toBeLessThanOrEqual(1920)
    expect(crop.y + crop.height).toBeLessThanOrEqual(1080)
    expect(crop.width * scale).toBeCloseTo(guide.width, 0)
  })
})
