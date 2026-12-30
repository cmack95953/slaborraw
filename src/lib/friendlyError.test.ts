import { describe, expect, it } from 'vitest'
import { AI_CREDITS_MESSAGE, friendlyScanError } from './friendlyError'
import { friendlyXaiError } from '../../worker/src/xaiError'

describe('provider errors', () => {
  it('hides the raw spending-limit text and team id', () => {
    const raw = 'Your team 123e4567-e89b-12d3-a456-426614174000 has either used all available credits or reached its monthly spending limit.'
    expect(friendlyXaiError(402, raw)).toBe(AI_CREDITS_MESSAGE)
    expect(friendlyScanError(raw)).toBe(AI_CREDITS_MESSAGE)
    expect(friendlyScanError(raw)).not.toContain('123e4567')
    expect(AI_CREDITS_MESSAGE).toContain('console.x.ai')
    expect(friendlyXaiError(403, 'permission-denied')).toBe(AI_CREDITS_MESSAGE)
  })
})
