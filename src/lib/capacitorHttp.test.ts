import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

describe('CapacitorHttp', () => {
  it('is enabled for the iOS TestFlight build', () => {
    const config = readFileSync(new URL('../../capacitor.config.ts', import.meta.url), 'utf8')
    expect(config).toContain('CapacitorHttp')
    expect(config).toMatch(/enabled:\s*true/)
    const device = readFileSync(new URL('./deviceSold.ts', import.meta.url), 'utf8')
    expect(device).toContain('CapacitorHttp.get')
    const api = readFileSync(new URL('./api.ts', import.meta.url), 'utf8')
    expect(api).toContain('priceOnDevice')
    expect(api).toContain('/reprice')
  })
})
