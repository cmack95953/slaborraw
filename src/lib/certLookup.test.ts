import { describe, expect, it } from 'vitest'
import { detectGrader, mapPsaCert, normalizeCert, parseCertPage } from '../../worker/src/certLookup'
import { detectGraderLabel } from './certDetect'

describe('cert lookup', () => {
  it('detects a PSA cert from an 8 or 9 digit number', () => {
    expect(detectGrader('12345678')).toBe('PSA')
    expect(detectGrader('PSA 123456789')).toBe('PSA')
    expect(normalizeCert('PSA-12345678')).toBe('12345678')
  })

  it('detects TAG and SGC formats', () => {
    expect(detectGrader('G7129933')).toBe('TAG')
    expect(detectGraderLabel('G7129933')).toBe('TAG')
    expect(detectGrader('1234567-890')).toBe('SGC')
    expect(detectGraderLabel('1234567-890')).toBe('SGC')
  })

  it('parses a public cert page', () => {
    const parsed = parseCertPage('<html><body>Year: 2024 Brand: Prizm Subject: Jayden Daniels Card Number: 347 Grade: 10</body></html>', 'PSA', '12345678')
    expect(parsed?.player).toContain('Jayden')
    expect(parsed?.grade).toBe('10')
    expect(parsed?.cardNumber).toBe('347')
  })

  it('maps PSA API fields including YearIssued and ImageURL', () => {
    const mapped = mapPsaCert('87654321', {
      Subject: 'Victor Wembanyama',
      YearIssued: '2023',
      Brand: 'Panini',
      Variety: 'Prizm',
      CardNumber: '136',
      CardGrade: '10',
      ImageURL: 'https://images.psacard.com/wembanyama.jpg',
    })
    expect(mapped?.year).toBe('2023')
    expect(mapped?.setName).toContain('Prizm')
    expect(mapped?.imageUrl).toBe('https://images.psacard.com/wembanyama.jpg')
    expect(mapped?.grade).toBe('10')
  })
})
