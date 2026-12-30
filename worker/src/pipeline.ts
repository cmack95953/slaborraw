import { z } from 'zod'
import { cardAnalysisSchema, priceCompSchema, type CardAnalysis } from './schema'
import {
  CHECKLIST_PROMPT,
  GRADED_COMPS_PROMPT,
  IDENTIFY_PROMPT,
  RAW_COMPS_PROMPT,
  cardQuery,
} from './prompt'
import { callGrok, extractJson } from './xai'

const identificationSchema = cardAnalysisSchema.shape.identification

const rawResultSchema = priceCompSchema.extend({
  sourceUrls: z.array(z.string()).default([]),
  notes: z.array(z.string()).default([]),
})

const gradedResultSchema = z.object({
  psa9: priceCompSchema,
  psa10: priceCompSchema,
  confidence: z.enum(['high', 'medium', 'low']),
  sourceUrls: z.array(z.string()).default([]),
  marketNotes: z.array(z.string()).default([]),
})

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
      marketNotes: uniqueNotes([...checklist.notes, ...raw.notes, ...graded.notes]),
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

  const result = await callGrok({
    apiKey: input.apiKey,
    model: input.identifyModel,
    system: IDENTIFY_PROMPT,
    text,
    images: input.images,
    search: false,
  })
  const card = parseJson(result.text, identificationSchema)
  return { card, ms: result.ms }
}

async function verifyChecklist(
  input: PipelineInput,
  card: CardAnalysis['identification'],
  query: string,
) {
  try {
    const result = await callGrok({
      apiKey: input.apiKey,
      model: input.researchModel,
      system: CHECKLIST_PROMPT,
      text: `Card query: ${query}\nCurrent identification JSON:\n${JSON.stringify(card)}`,
      search: true,
    })
    const json = extractJson(result.text)
    const parsed = json ? identificationSchema.safeParse({ ...card, ...JSON.parse(json) }) : null
    const extra = json ? (JSON.parse(json) as { checklistUrl?: string; notes?: string[] }) : {}
    return {
      card: parsed?.success ? parsed.data : card,
      url: extra.checklistUrl ?? null,
      notes: extra.notes ?? [],
      citations: result.citations,
      ms: result.ms,
    }
  } catch {
    return { card, url: null, notes: [], citations: [], ms: 0 }
  }
}

async function fetchRaw(input: PipelineInput, query: string) {
  const result = await callGrok({
    apiKey: input.apiKey,
    model: input.researchModel,
    system: RAW_COMPS_PROMPT,
    text: `Find live raw sold comps for: ${query}`,
    search: true,
  })
  const parsed = parseJson(result.text, rawResultSchema)
  return {
    comp: {
      average: parsed.average,
      saleCount: parsed.saleCount,
      sourceTag: parsed.sourceTag,
      estimationMethod: parsed.estimationMethod,
    },
    urls: parsed.sourceUrls,
    notes: parsed.notes,
    citations: result.citations,
    ms: result.ms,
  }
}

async function fetchGraded(input: PipelineInput, query: string) {
  const result = await callGrok({
    apiKey: input.apiKey,
    model: input.researchModel,
    system: GRADED_COMPS_PROMPT,
    text: `Find live PSA 9 and PSA 10 sold comps for: ${query}`,
    search: true,
  })
  const parsed = parseJson(result.text, gradedResultSchema)
  return {
    psa9: parsed.psa9,
    psa10: parsed.psa10,
    confidence: parsed.confidence,
    urls: parsed.sourceUrls,
    notes: parsed.marketNotes,
    citations: result.citations,
    ms: result.ms,
  }
}

function parseJson<T>(text: string, schema: z.ZodType<T>): T {
  const json = extractJson(text)
  if (!json) throw new Error('Model did not return JSON')
  const parsed = schema.safeParse(JSON.parse(json))
  if (!parsed.success) {
    throw new Error(parsed.error.issues.map((issue) => issue.message).join('; '))
  }
  return parsed.data
}

function uniqueUrls(urls: Array<string | null | undefined>): string[] {
  return [...new Set(urls.filter((url): url is string => Boolean(url && url.startsWith('http'))))]
}

function uniqueNotes(notes: string[]): string[] {
  return [...new Set(notes.map((note) => note.trim()).filter(Boolean))].slice(0, 6)
}
