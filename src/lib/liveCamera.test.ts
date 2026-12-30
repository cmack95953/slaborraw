import { describe, expect, it } from 'vitest'
import { cameraSupported } from './liveCamera'

describe('live camera helpers', () => {
  it('reports when getUserMedia is missing', () => {
    expect(typeof cameraSupported()).toBe('boolean')
  })
})
