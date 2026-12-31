import { z } from 'zod'

export const confidenceSchema = z.enum(['high', 'medium', 'low'])
export const sourceTagSchema = z.enum(['exact', 'estimated'])
export const sportSchema = z.enum([
  'Baseball',
  'Football',
  'Basketball',
  'Hockey',
  'Soccer',
  'Pokemon',
  'Other',
])

export const priceCompSchema = z.object({
  average: z.number().nullable(),
  saleCount: z.number().int().nonnegative(),
  sourceTag: sourceTagSchema,
  estimationMethod: z.string().nullable(),
})

export const cardAnalysisSchema = z.object({
  identification: z.object({
    year: z.string(),
    manufacturer: z.string(),
    setName: z.string(),
    subsetInsert: z.string().nullable(),
    cardNumber: z.string(),
    playerOrPokemon: z.string(),
    officialParallel: z.string().nullable(),
    printRun: z.string().nullable(),
    sportOrCategory: sportSchema,
    language: z.string().nullable(),
    rarityArtType: z.string().nullable(),
    isRookie: z.boolean(),
    confidence: confidenceSchema,
    alternatives: z.array(z.string()),
    slabbed: z.boolean().default(false),
    grader: z.enum(['PSA', 'BGS', 'SGC', 'CGC', 'TAG', 'other']).nullable().default(null),
    grade: z.string().nullable().default(null),
    certNumber: z.string().nullable().default(null),
    isAuto: z.boolean().default(false),
    autoType: z.enum(['on-card', 'sticker']).nullable().default(null),
    isRelic: z.boolean().default(false),
    relicType: z.enum(['patch', 'relic', 'memorabilia']).nullable().default(null),
    serial: z.string().nullable().default(null),
    variants: z.array(z.object({
      label: z.string(),
      officialParallel: z.string().nullable(),
      printRun: z.string().nullable(),
      subsetInsert: z.string().nullable(),
    })).default([]),
    needsBack: z.boolean().default(false),
    backReason: z.string().nullable().default(null),
    setConfidence: confidenceSchema.default('low'),
    verificationSources: z.array(z.string()).default([]),
    team: z.string().default(''),
    uniformLevel: z.enum(['pro', 'college', 'unknown']).default('unknown'),
    manualVerified: z.boolean().default(false),
    candidateSets: z.array(z.object({
      label: z.string(),
      year: z.string(),
      manufacturer: z.string(),
      setName: z.string(),
      subsetInsert: z.string().nullable(),
      cardNumber: z.string(),
      officialParallel: z.string().nullable(),
      printRun: z.string().nullable(),
    })).default([]),
  }),
  psaEntryString: z.string(),
  psaManual: z.object({
    year: z.string(),
    brandSet: z.string(),
    cardNumber: z.string(),
    playerVariety: z.string(),
    serialNumberedTo: z.string(),
  }),
  comps: z.object({
    raw: priceCompSchema,
    psa9: priceCompSchema,
    psa10: priceCompSchema,
    confidence: confidenceSchema,
    sourceUrls: z.array(z.string()),
    marketNotes: z.array(z.string()),
  }),
})

export type CardAnalysis = z.infer<typeof cardAnalysisSchema>

export const analyzeRequestSchema = z.object({
  images: z.array(z.string()).max(4).default([]),
  textOverride: z.string().max(2000).optional(),
  textOnly: z.string().max(4000).optional(),
  cacheKey: z.string().max(128).optional(),
  lockedSet: z.object({
    year: z.string().max(8),
    manufacturer: z.string().max(40),
    setName: z.string().max(80),
    sport: z.string().max(24),
    label: z.string().max(80),
  }).optional(),
})

const PRICE_COMP_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['average', 'saleCount', 'sourceTag', 'estimationMethod'],
  properties: {
    average: { type: ['number', 'null'] },
    saleCount: { type: 'integer' },
    sourceTag: { type: 'string', enum: ['exact', 'estimated'] },
    estimationMethod: { type: ['string', 'null'] },
  },
} as const

export const IDENTIFY_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: [
    'year',
    'manufacturer',
    'setName',
    'subsetInsert',
    'cardNumber',
    'playerOrPokemon',
    'officialParallel',
    'printRun',
    'sportOrCategory',
    'language',
    'rarityArtType',
    'isRookie',
    'confidence',
    'alternatives',
    'slabbed',
    'grader',
    'grade',
    'certNumber',
    'isAuto',
    'autoType',
    'isRelic',
    'relicType',
    'serial',
    'variants',
    'needsBack',
    'backReason',
    'setConfidence',
    'verificationSources',
    'team',
    'uniformLevel',
    'candidateSets',
  ],
  properties: {
    year: { type: 'string' },
    manufacturer: { type: 'string' },
    setName: { type: 'string' },
    subsetInsert: { type: ['string', 'null'] },
    cardNumber: { type: 'string' },
    playerOrPokemon: { type: 'string' },
    officialParallel: { type: ['string', 'null'] },
    printRun: { type: ['string', 'null'] },
    sportOrCategory: {
      type: 'string',
      enum: ['Baseball', 'Football', 'Basketball', 'Hockey', 'Soccer', 'Pokemon', 'Other'],
    },
    language: { type: ['string', 'null'] },
    rarityArtType: { type: ['string', 'null'] },
    isRookie: { type: 'boolean' },
    confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
    alternatives: { type: 'array', items: { type: 'string' } },
    slabbed: { type: 'boolean' },
    grader: { type: ['string', 'null'], enum: ['PSA', 'BGS', 'SGC', 'CGC', 'TAG', 'other', null] },
    grade: { type: ['string', 'null'] },
    certNumber: { type: ['string', 'null'] },
    isAuto: { type: 'boolean' },
    autoType: { type: ['string', 'null'], enum: ['on-card', 'sticker', null] },
    isRelic: { type: 'boolean' },
    relicType: { type: ['string', 'null'], enum: ['patch', 'relic', 'memorabilia', null] },
    serial: { type: ['string', 'null'] },
    variants: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['label', 'officialParallel', 'printRun', 'subsetInsert'],
        properties: {
          label: { type: 'string' },
          officialParallel: { type: ['string', 'null'] },
          printRun: { type: ['string', 'null'] },
          subsetInsert: { type: ['string', 'null'] },
        },
      },
    },
    needsBack: { type: 'boolean' },
    backReason: { type: ['string', 'null'] },
    setConfidence: { type: 'string', enum: ['high', 'medium', 'low'] },
    verificationSources: { type: 'array', items: { type: 'string' } },
    team: { type: 'string' },
    uniformLevel: { type: 'string', enum: ['pro', 'college', 'unknown'] },
    candidateSets: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['label', 'year', 'manufacturer', 'setName', 'subsetInsert', 'cardNumber', 'officialParallel', 'printRun'],
        properties: {
          label: { type: 'string' },
          year: { type: 'string' },
          manufacturer: { type: 'string' },
          setName: { type: 'string' },
          subsetInsert: { type: ['string', 'null'] },
          cardNumber: { type: 'string' },
          officialParallel: { type: ['string', 'null'] },
          printRun: { type: ['string', 'null'] },
        },
      },
    },
  },
} as const

export const CHECKLIST_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: [...IDENTIFY_JSON_SCHEMA.required, 'checklistUrl', 'notes'],
  properties: {
    ...IDENTIFY_JSON_SCHEMA.properties,
    checklistUrl: { type: ['string', 'null'] },
    notes: { type: 'array', items: { type: 'string' } },
  },
} as const

export const HELD_PRICE_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['average', 'saleCount', 'sourceTag', 'estimationMethod', 'sourceUrls', 'notes'],
  properties: {
    average: { type: ['number', 'null'] },
    saleCount: { type: 'integer' },
    sourceTag: { type: 'string', enum: ['exact', 'estimated'] },
    estimationMethod: { type: ['string', 'null'] },
    sourceUrls: { type: 'array', items: { type: 'string' } },
    notes: { type: 'array', items: { type: 'string' } },
  },
} as const

export const REPRICE_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['raw', 'psa9', 'psa10', 'confidence', 'sourceUrls', 'marketNotes'],
  properties: {
    raw: PRICE_COMP_JSON_SCHEMA,
    psa9: PRICE_COMP_JSON_SCHEMA,
    psa10: PRICE_COMP_JSON_SCHEMA,
    confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
    sourceUrls: { type: 'array', items: { type: 'string' } },
    marketNotes: { type: 'array', items: { type: 'string' } },
  },
} as const

export const RAW_COMPS_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['average', 'saleCount', 'sourceTag', 'estimationMethod', 'sourceUrls', 'notes'],
  properties: {
    average: { type: ['number', 'null'] },
    saleCount: { type: 'integer' },
    sourceTag: { type: 'string', enum: ['exact', 'estimated'] },
    estimationMethod: { type: ['string', 'null'] },
    sourceUrls: { type: 'array', items: { type: 'string' } },
    notes: { type: 'array', items: { type: 'string' } },
  },
} as const

export const GRADED_COMPS_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['psa9', 'psa10', 'confidence', 'sourceUrls', 'marketNotes'],
  properties: {
    psa9: PRICE_COMP_JSON_SCHEMA,
    psa10: PRICE_COMP_JSON_SCHEMA,
    confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
    sourceUrls: { type: 'array', items: { type: 'string' } },
    marketNotes: { type: 'array', items: { type: 'string' } },
  },
} as const

export const ANALYSIS_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['identification', 'psaEntryString', 'psaManual', 'comps'],
  properties: {
    identification: {
      type: 'object',
      additionalProperties: false,
      required: [
        'year',
        'manufacturer',
        'setName',
        'subsetInsert',
        'cardNumber',
        'playerOrPokemon',
        'officialParallel',
        'printRun',
        'sportOrCategory',
        'language',
        'rarityArtType',
        'isRookie',
        'confidence',
        'alternatives',
      ],
      properties: {
        year: { type: 'string' },
        manufacturer: { type: 'string' },
        setName: { type: 'string' },
        subsetInsert: { type: ['string', 'null'] },
        cardNumber: { type: 'string' },
        playerOrPokemon: { type: 'string' },
        officialParallel: { type: ['string', 'null'] },
        printRun: { type: ['string', 'null'] },
        sportOrCategory: {
          type: 'string',
          enum: ['Baseball', 'Football', 'Basketball', 'Hockey', 'Soccer', 'Pokemon', 'Other'],
        },
        language: { type: ['string', 'null'] },
        rarityArtType: { type: ['string', 'null'] },
        isRookie: { type: 'boolean' },
        confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
        alternatives: { type: 'array', items: { type: 'string' } },
      },
    },
    psaEntryString: { type: 'string' },
    psaManual: {
      type: 'object',
      additionalProperties: false,
      required: ['year', 'brandSet', 'cardNumber', 'playerVariety', 'serialNumberedTo'],
      properties: {
        year: { type: 'string' },
        brandSet: { type: 'string' },
        cardNumber: { type: 'string' },
        playerVariety: { type: 'string' },
        serialNumberedTo: { type: 'string' },
      },
    },
    comps: {
      type: 'object',
      additionalProperties: false,
      required: ['raw', 'psa9', 'psa10', 'confidence', 'sourceUrls', 'marketNotes'],
      properties: {
        raw: {
          type: 'object',
          additionalProperties: false,
          required: ['average', 'saleCount', 'sourceTag', 'estimationMethod'],
          properties: {
            average: { type: ['number', 'null'] },
            saleCount: { type: 'integer' },
            sourceTag: { type: 'string', enum: ['exact', 'estimated'] },
            estimationMethod: { type: ['string', 'null'] },
          },
        },
        psa9: {
          type: 'object',
          additionalProperties: false,
          required: ['average', 'saleCount', 'sourceTag', 'estimationMethod'],
          properties: {
            average: { type: ['number', 'null'] },
            saleCount: { type: 'integer' },
            sourceTag: { type: 'string', enum: ['exact', 'estimated'] },
            estimationMethod: { type: ['string', 'null'] },
          },
        },
        psa10: {
          type: 'object',
          additionalProperties: false,
          required: ['average', 'saleCount', 'sourceTag', 'estimationMethod'],
          properties: {
            average: { type: ['number', 'null'] },
            saleCount: { type: 'integer' },
            sourceTag: { type: 'string', enum: ['exact', 'estimated'] },
            estimationMethod: { type: ['string', 'null'] },
          },
        },
        confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
        sourceUrls: { type: 'array', items: { type: 'string' } },
        marketNotes: { type: 'array', items: { type: 'string' } },
      },
    },
  },
} as const
