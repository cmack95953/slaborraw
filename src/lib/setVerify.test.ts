import { describe, expect, it } from 'vitest'
import { SET_EVAL_CASES } from '../../worker/src/setEvalFixtures'
import { applySetDecision, isCollegeSet } from '../../worker/src/setVerify'

describe('set verification eval', () => {
  for (const fixture of SET_EVAL_CASES) {
    it(fixture.id, () => {
      const result = applySetDecision(fixture.evidence, fixture.verification, fixture.imageCount)
      if (fixture.expectNotSet) {
        expect(result.setName).not.toBe(fixture.expectNotSet)
        expect(result.candidateSets.some((candidate) => candidate.setName === fixture.expectNotSet)).toBe(false)
      }
      if (fixture.expectNeedsBack != null) expect(result.needsBack).toBe(fixture.expectNeedsBack)
      if (fixture.expectNeedsPick != null) expect(result.needsPick).toBe(fixture.expectNeedsPick)
      if (fixture.expectConfidence) expect(result.setConfidence).toBe(fixture.expectConfidence)
    })
  }

  it('treats Bowman University Best as a college set', () => {
    expect(isCollegeSet('Bowman University Best')).toBe(true)
    expect(isCollegeSet('Chrome')).toBe(false)
  })
})
