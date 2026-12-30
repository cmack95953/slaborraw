import { z } from 'zod'
import {
  CHECKLIST_JSON_SCHEMA,
  GRADED_COMPS_JSON_SCHEMA,
  IDENTIFY_JSON_SCHEMA,
  RAW_COMPS_JSON_SCHEMA,
  REPRICE_JSON_SCHEMA,
  cardAnalysisSchema,
  priceCompSchema,
  HELD_PRICE_JSON_SCHEMA,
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
import { fillFromRaw, labelNoPsaSales, missingPrice, NO_PSA_SALES } from './compsFallback'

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
  identified.card = normalizeTraits(identified.card)
  if (!identified.card.playerOrPokemon.trim() || !identified.card.setName.trim() || !identified.card.year.trim()) {
    throw new Error('Could not read the set or card number. A toploader or glare may be hiding the card. Retry, or search manually.')
  }
  timings.identify = identified.ms
  emit({
    type: 'identified',
    name: identified.card.playerOrPokemon,
    identification: identified.card,
  })

  const query = cardQuery(identified.card)
  emit({ type: 'stage', stage: 'checklist', label: 'Checking checklist' })

  if (identified.card.slabbed) {
    const heldLabel = heldGradeLabel(identified.card)
    emit({ type: 'stage', stage: 'graded', label: `${heldLabel} comps` })
    const [checklist, held] = await Promise.all([
      verifyChecklist(input, identified.card, query),
      fetchHeldPrice(input, query, heldLabel),
    ])
    timings.checklist = checklist.ms
    timings.held = held.ms
    emit({ type: 'partial', comps: heldPartial(identified.card, held.comp) })
    emit({ type: 'stage', stage: 'calculating', label: 'Calculating' })
    const identification = {
      ...keepTraits(checklist.card, identified.card),
      slabbed: true,
      grader: identified.card.grader,
      grade: identified.card.grade,
      certNumber: identified.card.certNumber,
    }
    const analysis = baseAnalysis(identification, {
      raw: UNAVAILABLE_COMP,
      psa9: identified.card.grader === 'PSA' && identified.card.grade === '9' ? held.comp : UNAVAILABLE_COMP,
      psa10: identified.card.grader === 'PSA' && identified.card.grade === '10' ? held.comp : UNAVAILABLE_COMP,
      confidence: held.comp.average == null ? 'low' : 'medium',
      sourceUrls: uniqueUrls([checklist.url, ...held.urls, ...checklist.citations, ...held.citations]),
      marketNotes: uniqueNotes(['Already graded', ...checklist.notes, ...held.notes, held.unavailable ? `${heldLabel} comps unavailable` : '']),
    })
    const parsed = cardAnalysisSchema.safeParse(analysis)
    if (!parsed.success) throw new Error('Merged analysis failed validation')
    emit({ type: 'done', analysis: parsed.data, timings })
    return parsed.data
  }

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

  const filled = await fillMissingPrices(input, cardQuery(keepTraits(checklist.card, identified.card)), raw, graded)
  raw.comp = filled.raw
  graded.psa9 = filled.psa9
  graded.psa10 = filled.psa10
  raw.notes = filled.rawNotes
  graded.notes = filled.gradedNotes

  emit({ type: 'partial', comps: { raw: raw.comp } })
  emit({ type: 'partial', comps: { psa9: graded.psa9, psa10: graded.psa10 } })
  emit({ type: 'stage', stage: 'calculating', label: 'Calculating' })

  const identification = keepTraits(checklist.card, identified.card)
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
        graded.notes.includes(NO_PSA_SALES) || raw.notes.includes(NO_PSA_SALES) ? NO_PSA_SALES : '',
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

  try {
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
    if (result.data.playerOrPokemon.trim() && result.data.setName.trim() && result.data.year.trim()) {
      return { card: result.data, ms: result.ms }
    }
  } catch {
    // Retry once. Toploader glare often makes the first read incomplete.
  }

  try {
    const retry = await callStructured({
      apiKey: input.apiKey,
      model: input.identifyModel,
      system: `${IDENTIFY_PROMPT}\nThe first read failed or was incomplete. Look again through any toploader, sleeve, or glare. Return the best readable year, set, player, and card number.`,
      text,
      images: input.images,
      imageDetail: 'high',
      search: false,
      format: { name: 'identify', schema: IDENTIFY_JSON_SCHEMA },
      schema: identificationSchema,
    })
    return { card: retry.data, ms: retry.ms }
  } catch {
    throw new Error('Could not read the set or card number. A toploader or glare may be hiding the card. Retry, or search manually.')
  }
}

async function fillMissingPrices(
  input: PipelineInput,
  query: string,
  raw: Awaited<ReturnType<typeof fetchRaw>>,
  graded: Awaited<ReturnType<typeof fetchGraded>>,
) {
  let rawComp = raw.comp
  let psa9 = graded.psa9
  let psa10 = graded.psa10
  const rawNotes = [...raw.notes]
  const gradedNotes = [...graded.notes]

  if (missingPrice(rawComp) || missingPrice(psa9) || missingPrice(psa10)) {
    try {
      const fallback = await callStructured({
        apiKey: input.apiKey,
        model: input.researchModel,
        system: `Price this card when exact sold comps are thin or missing. Search sold listings first, then active listings, then comparable parallels or similar players. Never use memorized prices. If there are no PSA sales, still return estimated PSA 9 and PSA 10 prices and include "No PSA sales yet" in marketNotes. Do not return null averages when any sold listing, active listing, or comparable exists.`,
        text: `Fill missing raw, PSA 9, and PSA 10 prices for: ${query}`,
        search: true,
        format: { name: 'reprice', schema: REPRICE_JSON_SCHEMA },
        schema: repriceSchema,
      })
      if (missingPrice(rawComp) && fallback.data.raw.average != null) rawComp = fallback.data.raw
      if (missingPrice(psa9) && fallback.data.psa9.average != null) psa9 = fallback.data.psa9
      if (missingPrice(psa10) && fallback.data.psa10.average != null) psa10 = fallback.data.psa10
      rawNotes.push(...fallback.data.marketNotes)
      gradedNotes.push(...fallback.data.marketNotes)
    } catch {
      // Keep the first-pass comps and estimate below when a raw price exists.
    }
  }

  const estimated = fillFromRaw(rawComp, psa9, psa10)
  if (estimated.filled) {
    psa9 = labelNoPsaSales(estimated.psa9, 'raw comps')
    psa10 = labelNoPsaSales(estimated.psa10, 'raw comps')
    gradedNotes.push(NO_PSA_SALES)
  } else if (missingPrice(graded.psa9) || missingPrice(graded.psa10)) {
    if (!missingPrice(psa9)) psa9 = labelNoPsaSales(psa9, psa9.estimationMethod || 'available listings')
    if (!missingPrice(psa10)) psa10 = labelNoPsaSales(psa10, psa10.estimationMethod || 'available listings')
    gradedNotes.push(NO_PSA_SALES)
  }

  return { raw: rawComp, psa9, psa10, rawNotes, gradedNotes }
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
      card: keepTraits(identification, card),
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

function normalizeTraits(card: CardAnalysis['identification']): CardAnalysis['identification'] {
  const printRun = card.printRun || (card.serial?.includes('/') ? `/${card.serial.split('/').pop()}` : card.printRun)
  let officialParallel = card.officialParallel
  if (card.isAuto && !/\bauto/i.test(`${card.subsetInsert ?? ''} ${officialParallel ?? ''}`)) {
    officialParallel = [officialParallel, 'Auto'].filter(Boolean).join(' ')
  }
  if (card.isRelic && !/\b(patch|relic|memorabilia)\b/i.test(`${card.subsetInsert ?? ''} ${officialParallel ?? ''}`)) {
    officialParallel = [officialParallel, card.relicType === 'patch' ? 'Patch' : 'Relic'].filter(Boolean).join(' ')
  }
  return { ...card, printRun: printRun ?? null, officialParallel }
}

function keepTraits(
  next: CardAnalysis['identification'],
  previous: CardAnalysis['identification'],
): CardAnalysis['identification'] {
  return normalizeTraits({
    ...next,
    isAuto: Boolean(next.isAuto || previous.isAuto),
    autoType: next.autoType ?? previous.autoType ?? null,
    isRelic: Boolean(next.isRelic || previous.isRelic),
    relicType: next.relicType ?? previous.relicType ?? null,
    serial: next.serial ?? previous.serial ?? null,
    variants: next.variants?.length ? next.variants : previous.variants ?? [],
  })
}

export function heldGradeLabel(card: { slabbed?: boolean; grader?: string | null; grade?: string | null }): string {
  if (!card.slabbed) return 'Raw'
  const grader = card.grader && card.grader !== 'other' ? card.grader : 'Graded'
  return `${grader} ${card.grade ?? ''}`.trim()
}

const repriceSchema = z.object({
  raw: priceCompSchema,
  psa9: priceCompSchema,
  psa10: priceCompSchema,
  confidence: z.enum(['high', 'medium', 'low']),
  sourceUrls: z.array(z.string()),
  marketNotes: z.array(z.string()),
})

export async function fetchVariantComps(input: Pick<PipelineInput, 'apiKey' | 'researchModel'>, query: string) {
  const result = await callStructured({
    apiKey: input.apiKey,
    model: input.researchModel,
    system: `Search live sold listings for this exact card. Return raw, PSA 9, and PSA 10 prices in one JSON object. Use eBay sold listings, 130point, PriceCharting, and PSA Auction Prices. Never use memorized prices. If the query includes Auto, Patch, or Relic, use only those autograph or memorabilia comps, never the non-auto parallel.`,
    text: `Price this exact card, raw and graded: ${query}`,
    search: true,
    format: { name: 'reprice', schema: REPRICE_JSON_SCHEMA },
    schema: repriceSchema,
  })
  const filled = fillFromRaw(result.data.raw, result.data.psa9, result.data.psa10)
  return {
    ...result.data,
    psa9: filled.filled ? labelNoPsaSales(filled.psa9, 'raw comps') : result.data.psa9,
    psa10: filled.filled ? labelNoPsaSales(filled.psa10, 'raw comps') : result.data.psa10,
    marketNotes: filled.filled ? [...result.data.marketNotes, NO_PSA_SALES] : result.data.marketNotes,
  }
}

export async function fetchHeldPrice(input: Pick<PipelineInput, 'apiKey' | 'researchModel'>, query: string, gradeLabel: string) {
  try {
    const result = await callStructured({
      apiKey: input.apiKey,
      model: input.researchModel,
      system: `Search live sold listings for this exact card in grade ${gradeLabel} only. Use eBay sold listings, 130point, PriceCharting, and Card Ladder if available. Never use memorized prices. Do not look up other grades. If the query includes Auto, Patch, or Relic, use only those autograph or memorabilia comps, never the non-auto parallel. Return the average sold price for ${gradeLabel}.`,
      text: `Find live ${gradeLabel} sold comps for: ${query} ${gradeLabel}`,
      search: true,
      format: { name: 'held_price', schema: HELD_PRICE_JSON_SCHEMA },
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
    return { comp: UNAVAILABLE_COMP, urls: [], notes: [], citations: [], ms: 0, unavailable: true }
  }
}

function heldPartial(card: CardAnalysis['identification'], comp: CardAnalysis['comps']['raw']) {
  if (card.grader === 'PSA' && card.grade === '10') return { psa10: comp }
  if (card.grader === 'PSA' && card.grade === '9') return { psa9: comp }
  return { raw: comp }
}

function baseAnalysis(identification: CardAnalysis['identification'], comps: CardAnalysis['comps']): CardAnalysis {
  return {
    identification,
    psaEntryString: '',
    psaManual: {
      year: identification.year,
      brandSet: identification.setName,
      cardNumber: identification.cardNumber,
      playerVariety: identification.playerOrPokemon,
      serialNumberedTo: identification.printRun?.replace(/^\//, '') ?? '',
    },
    comps,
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
