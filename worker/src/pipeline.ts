import { z } from 'zod'
import {
  CHECKLIST_JSON_SCHEMA,
  GRADED_COMPS_JSON_SCHEMA,
  IDENTIFY_JSON_SCHEMA,
  RAW_COMPS_JSON_SCHEMA,
  cardAnalysisSchema,
  priceCompSchema,
  type CardAnalysis,
} from './schema'
import {
  CHECKLIST_PROMPT,
  GRADED_COMPS_PROMPT,
  IDENTIFY_PROMPT,
  RAW_COMPS_PROMPT,
  cardQuery,
} from './prompt'
import { callGrok, extractJson, type JsonSchemaFormat } from './xai'

const identificationSchema = cardAnalysisSchema.shape.identification

const checklistSchema = identificationSchema.extend({
  checklistUrl: z.string().nullable(),
  notes: z.array(z.string()),
})

const rawResultSchema = priceCompSchema.extend({
  sourceUrls: z.array(z.string()),
  notes: z.array(z.string()),
})

const gradedResultSchema = z.object({
  psa9: priceCompSchema,
  psa10: priceCompSchema,
  confidence: z.enum(['high', 'medium', 'low']),
  sourceUrls: z.array(z.string()),
  marketNotes: z.array(z.string()),
})

const UNAVAILABLE_COMP = {
  average: null,
  saleCount: 0,
  sourceTag: 'estimated' as const,
  estimationMethod: 'Unavailable',
}

export type StageName = 'identifying' | 'checklist' | 'raw' | 'graded' | 'calculating'

export interface PipelineInput {
  apiKey: string
  identifyModel: string
  researchModel: string
  images: string[]
  textOverride?: string
  textOnly?: string
}

export interface PipelineEvent {
  type: 'stage' | 'identified' | 'partial' | 'done' | 'error'
  stage?: StageName
  label?: string
  name?: string
  identification?: CardAnalysis['identification']
  comps?: Partial<CardAnalysis['comps']>
  analysis?: CardAnalysis
  error?: string
  timings?: Record<string, number>
}

export async function runPipeline(
  input: PipelineInput,
  emit: (event: PipelineEvent) => void,
): Promise<CardAnalysis> {
  const timings: Record<string, number> = {}
  const hint = [input.textOnly, input.textOverride].filter(Boolean).join('\n')

  emit({ type: 'stage', stage: 'identifying', label: 'Identifying' })
  const identified = await identifyCard(input, hint)
  timings.identify = identified.ms
  emit({
    type: 'identified',
    name: identified.card.playerOrPokemon,
    identification: identified.card,
  })

  const query = cardQuery(identified.card)
  emit({ type: 'stage', stage: 'checklist', label: 'Checking checklist' })
  emit({ type: 'stage', stage: 'raw', label: 'Raw comps' })
  emit({ type: 'stage', stage: 'graded', label: 'PSA 9/10 comps' })

  const [checklist, raw, graded] = await Promise.all([
    verifyChecklist(input, identified.card, query),
    fetchRaw(input, query),
    fetchGraded(input, query),
  ])
  timings.checklist = checklist.ms
  timings.raw = raw.ms
  timings.graded = graded.ms

  emit({ type: 'partial', comps: { raw: raw.comp } })
  emit({ type: 'partial', comps: { psa9: graded.psa9, psa10: graded.psa10 } })
  emit({ type: 'stage', stage: 'calculating', label: 'Calculating' })

  const identification = checklist.card
  const analysis: CardAnalysis = {
    identification,
    psaEntryString: '',
    psaManual: {
      year: identification.year,
      brandSet: identification.setName,
      cardNumber: identification.cardNumber,
      playerVariety: identification.playerOrPokemon,
      serialNumberedTo: identification.printRun?.replace(/^\//, '') ?? '',
    },
    comps: {
      raw: raw.comp,
      psa9: graded.psa9,
      psa10: graded.psa10,
      confidence: graded.confidence,
      sourceUrls: uniqueUrls([
        checklist.url,
        ...raw.urls,
        ...graded.urls,
        ...checklist.citations,
        ...raw.citations,
        ...graded.citations,
      ]),
      marketNotes: uniqueNotes([
        ...checklist.notes,
        ...raw.notes,
        ...graded.notes,
        checklist.unavailable ? 'Checklist unavailable' : '',
        raw.unavailable ? 'Raw comps unavailable' : '',
        graded.unavailable ? 'PSA 9/10 comps unavailable' : '',
      ]),
    },
  }

  const parsed = cardAnalysisSchema.safeParse(analysis)
  if (!parsed.success) {
    throw new Error('Merged analysis failed validation')
  }
  emit({ type: 'done', analysis: parsed.data, timings })
  return parsed.data
}

async function identifyCard(input: PipelineInput, hint: string) {
  const text = [
    'Identify this trading card.',
    `Images attached: ${input.images.length}.`,
    hint ? `Collector notes:\n${hint}` : '',
  ]
    .filter(Boolean)
    .join('\n\n')

  const result = await callStructured({
    apiKey: input.apiKey,
    model: input.identifyModel,
    system: IDENTIFY_PROMPT,
    text,
    images: input.images,
    imageDetail: 'high',
    search: false,
    format: { name: 'identify', schema: IDENTIFY_JSON_SCHEMA },
    schema: identificationSchema,
  })
  return { card: result.data, ms: result.ms }
}

async function verifyChecklist(
  input: PipelineInput,
  card: CardAnalysis['identification'],
  query: string,
) {
  try {
    const result = await callStructured({
      apiKey: input.apiKey,
      model: input.researchModel,
      system: CHECKLIST_PROMPT,
      text: `Card query: ${query}\nCurrent identification JSON:\n${JSON.stringify(card)}`,
      search: true,
      format: { name: 'checklist', schema: CHECKLIST_JSON_SCHEMA },
      schema: checklistSchema,
    })
    const { checklistUrl, notes, ...identification } = result.data
    return {
      card: identification,
      url: checklistUrl,
      notes,
      citations: result.citations,
      ms: result.ms,
      unavailable: false,
    }
  } catch {
    return {
      card,
      url: null,
      notes: [],
      citations: [],
      ms: 0,
      unavailable: true,
    }
  }
}

async function fetchRaw(input: PipelineInput, query: string) {
  try {
    const result = await callStructured({
      apiKey: input.apiKey,
      model: input.researchModel,
      system: RAW_COMPS_PROMPT,
      text: `Find live raw sold comps for: ${query}`,
      search: true,
      format: { name: 'raw', schema: RAW_COMPS_JSON_SCHEMA },
      schema: rawResultSchema,
    })
    return {
      comp: {
        average: result.data.average,
        saleCount: result.data.saleCount,
        sourceTag: result.data.sourceTag,
        estimationMethod: result.data.estimationMethod,
      },
      urls: result.data.sourceUrls,
      notes: result.data.notes,
      citations: result.citations,
      ms: result.ms,
      unavailable: false,
    }
  } catch {
    return {
      comp: UNAVAILABLE_COMP,
      urls: [],
      notes: [],
      citations: [],
      ms: 0,
      unavailable: true,
    }
  }
}

async function fetchGraded(input: PipelineInput, query: string) {
  try {
    const result = await callStructured({
      apiKey: input.apiKey,
      model: input.researchModel,
      system: GRADED_COMPS_PROMPT,
      text: `Find live PSA 9 and PSA 10 sold comps for: ${query}`,
      search: true,
      format: { name: 'graded', schema: GRADED_COMPS_JSON_SCHEMA },
      schema: gradedResultSchema,
    })
    return {
      psa9: result.data.psa9,
      psa10: result.data.psa10,
      confidence: result.data.confidence,
      urls: result.data.sourceUrls,
      notes: result.data.marketNotes,
      citations: result.citations,
      ms: result.ms,
      unavailable: false,
    }
  } catch {
    return {
      psa9: UNAVAILABLE_COMP,
      psa10: UNAVAILABLE_COMP,
      confidence: 'low' as const,
      urls: [],
      notes: [],
      citations: [],
      ms: 0,
      unavailable: true,
    }
  }
}

async function callStructured<T>(
  call: {
    apiKey: string
    model: string
    system: string
    text: string
    images?: string[]
    imageDetail?: 'low' | 'high'
    search?: boolean
    format: JsonSchemaFormat
    schema: z.ZodType<T>
  },
): Promise<{ data: T; citations: string[]; ms: number }> {
  const first = await callGrok(call)
  const parsed = tryParse(first.text, call.schema)
  if (parsed.success) {
    return { data: parsed.data, citations: first.citations, ms: first.ms }
  }

  const repaired = await callGrok({
    ...call,
    search: false,
    images: undefined,
    text: `The previous answer was not valid JSON for the ${call.format.name} schema.\nValidation issues:\n${parsed.error}\n\nPrevious answer:\n${first.text.slice(0, 8000)}\n\nReturn only a JSON object that matches the schema.`,
  })
  const second = tryParse(repaired.text, call.schema)
  if (!second.success) {
    throw new Error(second.error)
  }
  return {
    data: second.data,
    citations: [...first.citations, ...repaired.citations],
    ms: first.ms + repaired.ms,
  }
}

function tryParse<T>(text: string, schema: z.ZodType<T>): { success: true; data: T } | { success: false; error: string } {
  const json = extractJson(text)
  if (!json) return { success: false, error: 'Model did not return JSON' }
  try {
    const parsed = schema.safeParse(JSON.parse(json))
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues.map((issue) => issue.message).join('; ') }
    }
    return { success: true, data: parsed.data }
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'JSON parse failed' }
  }
}

function uniqueUrls(urls: Array<string | null | undefined>): string[] {
  return [...new Set(urls.filter((url): url is string => Boolean(url && url.startsWith('http'))))]
}

function uniqueNotes(notes: string[]): string[] {
  return [...new Set(notes.map((note) => note.trim()).filter(Boolean))].slice(0, 8)
}
