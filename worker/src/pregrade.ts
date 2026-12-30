import { z } from 'zod'
import { callGrok, extractJson, type JsonSchemaFormat } from './xai'

// PSA centering and grade rubric used by the pre-grade prompt.
// Current PSA 10 standard: https://www.psacard.com/gradingstandards
//   Gem Mint 10: centering within about 55/45 front and 75/25 reverse.
// PSA published grade notes: https://www.psacard.com/Articles/ArticleView/117/grading-your-cards
//   Mint 9: about 60/40 to 65/35 front and 90/10 reverse.
//   NM-MT 8: about 65/35 to 70/30 front and 90/10 reverse.
//   NM 7: about 70/30 to 75/25 front and 90/10 reverse.
//   EX-MT 6: 80/20 front and 90/10 reverse.
//   EX 5 and VG-EX 4: 85/15 front and 90/10 reverse.
//   VG 3, Good 2, Poor 1: 90/10 front and reverse.
// A 5% front-centering leeway can apply at NM 7 or better when eye appeal is strong.
export const PSA_RUBRIC = `
PSA Gem Mint 10: virtually perfect. Four sharp corners, full original gloss, no staining. Centering within about 55/45 front and 75/25 reverse.
PSA Mint 9: one minor flaw only, such as a slight reverse wax stain, minor print imperfection, or slightly off-white borders. Centering about 60/40 front and 90/10 reverse.
PSA NM-MT 8: slight corner fraying, minor print imperfection, slightly off-white borders. Centering about 65/35 front and 90/10 reverse.
PSA NM 7: slight surface wear visible on close inspection, slight corner fraying. Centering about 70/30 front and 90/10 reverse.
PSA EX-MT 6: visible surface wear or a print defect, slight edge notching. Centering 80/20 front and 90/10 reverse.
PSA EX 5: very minor corner rounding, more visible wear. Centering 85/15 front and 90/10 reverse.
PSA VG-EX 4: slightly rounded corners, noticeable but modest wear, possible light crease. Centering 85/15 front and 90/10 reverse.
PSA VG 3: evident corner rounding, surface wear, possible crease. Centering 90/10 front and reverse.
PSA Good 2: accelerated corner rounding, obvious wear, possible creases. Centering 90/10 front and reverse.
PSA Poor 1: extreme wear, heavy creases, possible missing pieces. Centering 90/10 or worse.
`.trim()

const categorySchema = z.object({
  score: z.number().min(1).max(10),
  notes: z.string(),
})

export const pregradeSchema = z.object({
  usable: z.boolean(),
  retakeGuidance: z.array(z.string()),
  centering: z.object({
    frontLR: z.string(),
    frontTB: z.string(),
    backLR: z.string(),
    backTB: z.string(),
    score: z.number().min(1).max(10),
    notes: z.string(),
  }),
  corners: categorySchema,
  edges: categorySchema,
  surface: categorySchema,
  estimatedGrade: z.number().min(1).max(10).nullable(),
  rangeLow: z.number().min(1).max(10).nullable(),
  rangeHigh: z.number().min(1).max(10).nullable(),
  confidence: z.enum(['high', 'medium', 'low']),
  flaws: z.array(z.string()),
})

export type PregradeResult = z.infer<typeof pregradeSchema>

export const PREGRADE_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['usable', 'retakeGuidance', 'centering', 'corners', 'edges', 'surface', 'estimatedGrade', 'rangeLow', 'rangeHigh', 'confidence', 'flaws'],
  properties: {
    usable: { type: 'boolean' },
    retakeGuidance: { type: 'array', items: { type: 'string' } },
    centering: {
      type: 'object',
      additionalProperties: false,
      required: ['frontLR', 'frontTB', 'backLR', 'backTB', 'score', 'notes'],
      properties: {
        frontLR: { type: 'string' },
        frontTB: { type: 'string' },
        backLR: { type: 'string' },
        backTB: { type: 'string' },
        score: { type: 'number' },
        notes: { type: 'string' },
      },
    },
    corners: categoryProps(),
    edges: categoryProps(),
    surface: categoryProps(),
    estimatedGrade: { type: ['number', 'null'] },
    rangeLow: { type: ['number', 'null'] },
    rangeHigh: { type: ['number', 'null'] },
    confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
    flaws: { type: 'array', items: { type: 'string' } },
  },
} as const

function categoryProps() {
  return {
    type: 'object',
    additionalProperties: false,
    required: ['score', 'notes'],
    properties: {
      score: { type: 'number' },
      notes: { type: 'string' },
    },
  }
}

const PREGRADE_PROMPT = `You estimate a PSA grade from a front photo and a back photo. This is an estimate, not a PSA grade.

Use this rubric:
${PSA_RUBRIC}

If either photo is missing, blurry, glared, tilted, cropped, still in a sleeve or toploader, or too far away to judge corners, edges, surface, or centering, set usable false. Do not guess a grade. Put specific retake guidance in retakeGuidance, using phrases such as:
- use a dark background for this light-bordered card
- use a light background
- more even lighting / reduce glare
- move closer
- remove from sleeve or toploader
- hold flat, no tilt
- photograph the back as well as the front

When usable is true, estimate left/right and top/bottom centering on the front and back as ratios like "55/45". Score centering, corners, edges, and surface from 1 to 10. Give estimatedGrade, a likely range, confidence, and the specific flaws you can see.`

export async function runPregrade(input: { apiKey: string; model: string; images: string[] }): Promise<PregradeResult> {
  if (input.images.length < 2) {
    return {
      usable: false,
      retakeGuidance: ['Photograph the back as well as the front'],
      centering: { frontLR: '', frontTB: '', backLR: '', backTB: '', score: 1, notes: 'Back photo missing' },
      corners: { score: 1, notes: 'Not judged' },
      edges: { score: 1, notes: 'Not judged' },
      surface: { score: 1, notes: 'Not judged' },
      estimatedGrade: null,
      rangeLow: null,
      rangeHigh: null,
      confidence: 'low',
      flaws: [],
    }
  }

  const format: JsonSchemaFormat = { name: 'pregrade', schema: PREGRADE_JSON_SCHEMA as unknown as Record<string, unknown> }
  const result = await callGrok({
    apiKey: input.apiKey,
    model: input.model,
    system: PREGRADE_PROMPT,
    text: 'Estimate the PSA grade from the front photo first and the back photo second.',
    images: input.images.slice(0, 2),
    imageDetail: 'high',
    search: false,
    format,
  })
  const parsed = pregradeSchema.safeParse(extractJson(result.text))
  if (!parsed.success) throw new Error('Pre-grade did not return JSON')
  if (!parsed.data.usable) {
    return { ...parsed.data, estimatedGrade: null, rangeLow: null, rangeHigh: null }
  }
  return parsed.data
}
