import { describe, expect, it } from 'vitest'
import { detectGrader, normalizeCert, parseCertPage } from '../../worker/src/certLookup'

describe('cert lookup', () => {
  it('detects a PSA cert from an 8 or 9 digit number', () => {
    expect(detectGrader('12345678')).toBe('PSA')
    expect(detectGrader('PSA 123456789')).toBe('PSA')
    expect(normalizeCert('PSA-12345678')).toBe('12345678')
  })

  it('parses a public cert page', () => {
    const parsed = parseCertPage('<html><body>Year: 2024 Brand: Prizm Subject: Jayden Daniels Card Number: 347 Grade: 10</body></html>', 'PSA', '12345678')
    expect(parsed?.player).toContain('Jayden')
    expect(parsed?.grade).toBe('10')
    expect(parsed?.cardNumber).toBe('347')
  })
})
