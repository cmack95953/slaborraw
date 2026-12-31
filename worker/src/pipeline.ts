import { z } from 'zod'
import {
  CHECKLIST_JSON_SCHEMA,
  IDENTIFY_JSON_SCHEMA,
  cardAnalysisSchema,
  type CardAnalysis,
} from './schema'
import {
  CHECKLIST_PROMPT,
  EVIDENCE_PROMPT,
  SET_VERIFY_PROMPT,
  cardQuery,
} from './prompt'
import { callGrok, extractJson, type JsonSchemaFormat } from './xai'
import { applySetDecision, type SetEvidence } from './setVerify'
import { correctCardYear } from './cardYear'
import { fetchSoldSales, priceFromSoldSales, type EbaySoldEnv } from './soldComps'
import { lookupSetParallelDetails } from './setParallels'
import { hobbyParallel, normalizePrintRun } from './parallelAlias'

const identificationSchema = cardAnalysisSchema.shape.identification

const checklistSchema = identificationSchema.extend({
  checklistUrl: z.string().nullable(),
  notes: z.array(z.string()),
})

const UNAVAILABLE_COMP = {
  average: null,
  saleCount: 0,
  sourceTag: 'exact' as const,
  estimationMethod: 'No sales found',
}

export type StageName = 'identifying' | 'checklist' | 'raw' | 'graded' | 'calculating'

export class NeedsPickSignal extends Error {
  identification: CardAnalysis['identification']
  constructor(identification: CardAnalysis['identification']) {
    super('Pick the matching set')
    this.identification = identification
  }
}

export class NeedsBackSignal extends Error {
  reason: string
  identification: CardAnalysis['identification']
  constructor(reason: string, identification: CardAnalysis['identification']) {
    super(reason)
    this.reason = reason
    this.identification = identification
  }
}

function blankField(value: string | null | undefined): boolean {
  const text = (value ?? '').trim()
  return !text || /^(null|undefined|error|unknown|n\/a)$/i.test(text)
}

function cleanIdentification(card: CardAnalysis['identification']): CardAnalysis['identification'] {
  const clean = (value: string | null | undefined) => (blankField(value) ? '' : (value ?? '').trim())
  return correctCardYear({
    ...card,
    year: clean(card.year),
    manufacturer: clean(card.manufacturer),
    setName: clean(card.setName),
    cardNumber: clean(card.cardNumber),
    playerOrPokemon: clean(card.playerOrPokemon),
    officialParallel: blankField(card.officialParallel) ? null : (hobbyParallel(card.officialParallel) ?? card.officialParallel),
    printRun: normalizePrintRun(card.printRun) ?? (blankField(card.printRun) ? null : card.printRun),
  })
}

function shouldAskForBack(card: CardAnalysis['identification'], imageCount: number, textOnly: boolean): boolean {
  if (textOnly || imageCount >= 2) return false
  if (blankField(card.playerOrPokemon)) return true
  return card.confidence === 'low' && (card.candidateSets?.length ?? 0) >= 2
}

export interface PipelineInput {
  apiKey: string
  identifyModel: string
  researchModel: string
  images: string[]
  textOverride?: string
  textOnly?: string
  cacheKey?: string
  kv?: KVNamespace
  searchBudget?: { left: number }
  ebay?: EbaySoldEnv
  lockedSet?: import('./setChecklist').LockedSet
  sessionSets?: import('./setShortlist').SessionSet[]
  cueMappings?: import('./setShortlist').CueMapping[]
  backScan?: boolean
}

export interface PipelineEvent {
  type: 'stage' | 'identified' | 'partial' | 'done' | 'error' | 'needsBack' | 'needsPick'
  reason?: string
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
  identified.card = cleanIdentification(normalizeTraits(identified.card))
  emit({
    type: 'identified',
    name: identified.card.playerOrPokemon,
    identification: identified.card,
  })
  if (input.lockedSet) {
    const { loadSetChecklist, snapChecklistCard } = await import('./setChecklist')
    const checklist = await loadSetChecklist(input.lockedSet, { SLABORRAW_KV: input.kv, XAI_API_KEY: input.apiKey, RESEARCH_MODEL: input.researchModel })
    const snapped = snapChecklistCard(checklist, identified.card.playerOrPokemon, identified.card.cardNumber)
    identified.card = {
      ...identified.card,
      year: input.lockedSet.year,
      manufacturer: input.lockedSet.manufacturer || identified.card.manufacturer,
      setName: input.lockedSet.setName,
      sportOrCategory: (input.lockedSet.sport as CardAnalysis['identification']['sportOrCategory']) || identified.card.sportOrCategory,
      cardNumber: snapped?.cardNumber || identified.card.cardNumber,
      playerOrPokemon: snapped?.playerOrPokemon || identified.card.playerOrPokemon,
      setConfidence: 'high',
      confidence: 'high',
      manualVerified: true,
      needsBack: !snapped,
      backReason: snapped ? null : 'Could not match this player or card number to the locked set.',
    }
    const parallels = await lookupSetParallelDetails({
      year: input.lockedSet.year,
      manufacturer: input.lockedSet.manufacturer,
      setName: input.lockedSet.setName,
      sport: input.lockedSet.sport,
    }, { SLABORRAW_KV: input.kv, XAI_API_KEY: input.apiKey, RESEARCH_MODEL: input.researchModel })
    identified.card = { ...identified.card, variants: parallels.parallels }
  }
  emit({ type: 'stage', stage: 'checklist', label: input.lockedSet ? 'Locked set' : 'Verifying set' })
  if (!input.lockedSet && identified.card.setConfidence !== 'high' && (input.images.length >= 2 || Boolean(input.textOnly?.trim()))) {
    emit({ type: 'needsPick', identification: identified.card, name: identified.card.playerOrPokemon || undefined })
    throw new NeedsPickSignal(identified.card)
  }
  if (!input.lockedSet) {
    identified.card = {
      ...identified.card,
      needsBack: shouldAskForBack(identified.card, input.images.length, Boolean(input.textOnly?.trim())),
      backReason: shouldAskForBack(identified.card, input.images.length, Boolean(input.textOnly?.trim()))
        ? (identified.card.backReason?.trim() || 'Scan the back to confirm this match.')
        : null,
    }
  }
  if (!identified.card.playerOrPokemon.trim() && !identified.card.setName.trim() && !identified.card.year.trim()) {
    throw new Error('Could not identify this card. Retry, scan the back, or search manually.')
  }
  timings.identify = identified.ms

  const query = cardQuery(identified.card)

  if (identified.card.slabbed) {
    const heldLabel = heldGradeLabel(identified.card)
    emit({ type: 'stage', stage: 'graded', label: `${heldLabel} comps` })
  const checklist = identified.card.setConfidence === 'high'
    ? { card: identified.card, url: null, notes: [], citations: [], ms: 0, unavailable: false }
    : canSearch(input) ? await verifyChecklist(takeSearch(input), identified.card, query) : { card: identified.card, url: null, notes: [], citations: [], ms: 0, unavailable: true }
  const heldCard = correctCardYear(keepTraits(checklist.card, identified.card))
  const held = await fetchHeldPrice(input.ebay ?? {}, heldCard, heldLabel)
    timings.checklist = checklist.ms
    timings.held = held.ms
    emit({ type: 'partial', comps: heldPartial(identified.card, held.comp) })
    emit({ type: 'stage', stage: 'calculating', label: 'Calculating' })
    const identification = {
      ...correctCardYear(keepTraits(checklist.card, identified.card)),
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

  const checklist = identified.card.setConfidence === 'high'
    ? { card: identified.card, url: null as string | null, notes: [] as string[], citations: [] as string[], ms: 0, unavailable: false }
    : canSearch(input) ? await verifyChecklist(takeSearch(input), identified.card, query) : { card: identified.card, url: null as string | null, notes: [] as string[], citations: [] as string[], ms: 0, unavailable: true }
  const pricedCard = correctCardYear(keepTraits(checklist.card, identified.card))
  const priced = await fetchScanComps(input, pricedCard)
  const raw = { comp: priced.raw, urls: priced.urls, notes: priced.notes, citations: priced.citations, ms: priced.ms, unavailable: priced.raw.average == null }
  const graded = { psa9: priced.psa9, psa10: priced.psa10, confidence: priced.confidence, urls: priced.urls, notes: priced.notes, citations: priced.citations, ms: priced.ms, unavailable: priced.psa9.average == null && priced.psa10.average == null }
  timings.checklist = checklist.ms
  timings.raw = raw.ms
  timings.graded = graded.ms

  emit({ type: 'partial', comps: { raw: raw.comp } })
  emit({ type: 'partial', comps: { psa9: graded.psa9, psa10: graded.psa10 } })
  emit({ type: 'stage', stage: 'calculating', label: 'Calculating' })

  const identification = correctCardYear(keepTraits(checklist.card, identified.card))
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
        raw.comp.average == null ? 'No sales found' : '',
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

const evidenceSchema = z.object({
  playerOrPokemon: z.string(),
  team: z.string(),
  uniformLevel: z.enum(['pro', 'college', 'unknown']),
  brandText: z.array(z.string()),
  designNotes: z.string(),
  cardNumber: z.string(),
  serial: z.string().nullable(),
  yearText: z.string(),
  rcLogo: z.boolean(),
  isAuto: z.boolean(),
  isRelic: z.boolean(),
  relicType: z.enum(['patch', 'relic', 'memorabilia']).nullable(),
  visibleSetText: z.string(),
  confidence: z.enum(['high', 'medium', 'low']),
  sportOrCategory: z.enum(['Baseball', 'Football', 'Basketball', 'Hockey', 'Soccer', 'Pokemon', 'Other']),
  language: z.string().nullable(),
  slabbed: z.boolean(),
  grader: z.enum(['PSA', 'BGS', 'SGC', 'CGC', 'TAG', 'other']).nullable(),
  grade: z.string().nullable(),
  certNumber: z.string().nullable(),
})

const EVIDENCE_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['playerOrPokemon', 'team', 'uniformLevel', 'brandText', 'designNotes', 'cardNumber', 'serial', 'yearText', 'rcLogo', 'isAuto', 'isRelic', 'relicType', 'visibleSetText', 'confidence', 'sportOrCategory', 'language', 'slabbed', 'grader', 'grade', 'certNumber'],
  properties: {
    playerOrPokemon: { type: 'string' },
    team: { type: 'string' },
    uniformLevel: { type: 'string', enum: ['pro', 'college', 'unknown'] },
    brandText: { type: 'array', items: { type: 'string' } },
    designNotes: { type: 'string' },
    cardNumber: { type: 'string' },
    serial: { type: ['string', 'null'] },
    yearText: { type: 'string' },
    rcLogo: { type: 'boolean' },
    isAuto: { type: 'boolean' },
    isRelic: { type: 'boolean' },
    relicType: { type: ['string', 'null'], enum: ['patch', 'relic', 'memorabilia', null] },
    visibleSetText: { type: 'string' },
    confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
    sportOrCategory: { type: 'string', enum: ['Baseball', 'Football', 'Basketball', 'Hockey', 'Soccer', 'Pokemon', 'Other'] },
    language: { type: ['string', 'null'] },
    slabbed: { type: 'boolean' },
    grader: { type: ['string', 'null'], enum: ['PSA', 'BGS', 'SGC', 'CGC', 'TAG', 'other', null] },
    grade: { type: ['string', 'null'] },
    certNumber: { type: ['string', 'null'] },
  },
} as const

async function identifyCard(input: PipelineInput, hint: string) {
  const started = Date.now()
  let evidence: SetEvidence & z.infer<typeof evidenceSchema>
  const evidenceCacheKey = input.cacheKey ? `evidence:${input.cacheKey}` : ''
  const cachedEvidence = evidenceCacheKey && input.kv ? await input.kv.get(evidenceCacheKey) : null
  if (cachedEvidence) {
    evidence = JSON.parse(cachedEvidence) as SetEvidence & z.infer<typeof evidenceSchema>
  } else if (input.images.length) {
    const seen = await callStructured({
      apiKey: input.apiKey,
      model: input.identifyModel,
      system: EVIDENCE_PROMPT,
      text: [`Read the visible evidence only.`, `Images attached: ${input.images.length}.`, hint ? `Collector notes:\n${hint}` : ''].filter(Boolean).join('\n\n'),
      images: input.images,
      imageDetail: 'high',
      search: false,
      format: { name: 'evidence', schema: EVIDENCE_JSON_SCHEMA as unknown as Record<string, unknown> },
      schema: evidenceSchema,
    })
    evidence = seen.data
    if (evidenceCacheKey && input.kv) {
      await input.kv.put(evidenceCacheKey, JSON.stringify(evidence), { expirationTtl: 60 * 60 * 24 * 14 })
    }
  } else {
    evidence = {
      playerOrPokemon: hint,
      team: '',
      uniformLevel: 'unknown',
      brandText: [],
      designNotes: hint,
      cardNumber: '',
      serial: null,
      yearText: '',
      rcLogo: false,
      isAuto: /\bauto/i.test(hint),
      isRelic: /\b(relic|patch)\b/i.test(hint),
      relicType: null,
      visibleSetText: hint,
      sportOrCategory: 'Other',
      language: null,
      slabbed: false,
      grader: null,
      grade: null,
      certNumber: null,
      confidence: hint.trim() ? 'high' : 'low',
    }
  }

  const manualSet = Boolean(input.textOverride?.trim() || input.textOnly?.trim())
  const knownSet = Boolean(evidence.visibleSetText.trim()) || manualSet
  if (!input.lockedSet) {
    const { buildShortlist, matchShortlist, candidateFromMatch, exactBackMatch } = await import('./setShortlist')
    const { loadSetChecklist } = await import('./setChecklist')
    const shortlist = buildShortlist(evidence, input.sessionSets, input.cueMappings)
    if (input.backScan && evidence.cardNumber) {
      for (const set of shortlist) {
        const checklist = await loadSetChecklist(set, { SLABORRAW_KV: input.kv, XAI_API_KEY: input.apiKey, RESEARCH_MODEL: input.researchModel })
        const exact = exactBackMatch(checklist, evidence.cardNumber, evidence.playerOrPokemon)
        if (!exact) continue
        return {
          card: {
            ...identificationFromEvidence(evidence, hint),
            year: set.year,
            manufacturer: set.manufacturer,
            setName: set.setName,
            sportOrCategory: (set.sport as CardAnalysis['identification']['sportOrCategory']) || evidence.sportOrCategory,
            cardNumber: exact.cardNumber,
            playerOrPokemon: exact.playerOrPokemon,
            setConfidence: 'high',
            confidence: 'high',
            verificationSources: ['checklist'],
            candidateSets: [],
            needsBack: false,
          } as CardAnalysis['identification'],
          ms: Date.now() - started,
        }
      }
    }
    const matches = await matchShortlist(evidence, shortlist, { SLABORRAW_KV: input.kv, XAI_API_KEY: input.apiKey, RESEARCH_MODEL: input.researchModel })
    if (matches.length === 1) {
      const match = matches[0]!
      return {
        card: {
          ...identificationFromEvidence(evidence, hint),
          year: match.set.year,
          manufacturer: match.set.manufacturer,
          setName: match.set.setName,
          sportOrCategory: (match.set.sport as CardAnalysis['identification']['sportOrCategory']) || evidence.sportOrCategory,
          cardNumber: match.card.cardNumber,
          playerOrPokemon: match.card.playerOrPokemon,
          setConfidence: 'high',
          confidence: 'high',
          verificationSources: ['checklist'],
          candidateSets: [],
          needsBack: false,
        } as CardAnalysis['identification'],
        ms: Date.now() - started,
      }
    }
    if (matches.length > 1) {
      const candidates = matches.slice(0, 3).map(candidateFromMatch)
      return {
        card: {
          ...identificationFromEvidence(evidence, hint),
          setConfidence: 'low',
          confidence: 'low',
          candidateSets: candidates,
          needsBack: false,
          backReason: null,
        } as CardAnalysis['identification'],
        ms: Date.now() - started,
      }
    }
  }

  const skipSearch = evidence.confidence === 'high' && knownSet && Boolean(evidence.yearText.trim()) && Boolean(evidence.cardNumber.trim())
  const cachedVerify = !skipSearch && input.kv && evidence.cardNumber
    ? await input.kv.get(`verify:${evidence.visibleSetText}|${evidence.cardNumber}|${evidence.playerOrPokemon}`.toLowerCase())
    : null

  if (skipSearch || cachedVerify) {
    const verifiedData = cachedVerify ? JSON.parse(cachedVerify) as CardAnalysis['identification'] : identificationFromEvidence(evidence, hint)
    return { card: verifiedData, ms: Date.now() - started }
  }

  if (input.searchBudget && input.searchBudget.left <= 0) {
    return { card: identificationFromEvidence(evidence, hint), ms: Date.now() - started }
  }
  if (input.searchBudget) input.searchBudget.left -= 1

  const verified = await callStructured({
    apiKey: input.apiKey,
    model: input.researchModel,
    system: SET_VERIFY_PROMPT,
    text: `Observable evidence:\n${JSON.stringify(evidence)}\nCollector notes:\n${hint || 'none'}\nImages attached: ${input.images.length}.`,
    search: true,
    format: { name: 'identify', schema: IDENTIFY_JSON_SCHEMA },
    schema: identificationSchema,
  })

  const decision = applySetDecision(
    {
      playerOrPokemon: evidence.playerOrPokemon,
      team: evidence.team,
      uniformLevel: evidence.uniformLevel,
      brandText: evidence.brandText,
      designNotes: evidence.designNotes,
      cardNumber: evidence.cardNumber,
      serial: evidence.serial,
      yearText: evidence.yearText,
      rcLogo: evidence.rcLogo,
      isAuto: evidence.isAuto,
      isRelic: evidence.isRelic,
      visibleSetText: evidence.visibleSetText,
      sportOrCategory: evidence.sportOrCategory,
    },
    {
      year: verified.data.year,
      manufacturer: verified.data.manufacturer,
      setName: verified.data.setName,
      subsetInsert: verified.data.subsetInsert,
      cardNumber: verified.data.cardNumber || evidence.cardNumber,
      officialParallel: verified.data.officialParallel,
      printRun: verified.data.printRun,
      setConfidence: verified.data.setConfidence,
      verificationSources: verified.data.verificationSources,
      checklistConfirmed: verified.data.verificationSources.length > 0 && Boolean((verified.data.cardNumber || evidence.cardNumber).trim()),
      parallelConfirmed: !verified.data.officialParallel || verified.data.verificationSources.length > 0,
      candidateSets: verified.data.candidateSets,
      team: verified.data.team || evidence.team,
      uniformLevel: evidence.uniformLevel,
    },
    input.images.length || (input.textOnly ? 2 : 1),
  )

  const card = {
    ...verified.data,
    playerOrPokemon: verified.data.playerOrPokemon || evidence.playerOrPokemon,
    cardNumber: decision.setName ? (verified.data.cardNumber || evidence.cardNumber) : verified.data.cardNumber,
    setName: decision.setName,
    year: decision.year,
    manufacturer: decision.manufacturer || verified.data.manufacturer,
    isAuto: verified.data.isAuto || evidence.isAuto,
    isRelic: verified.data.isRelic || evidence.isRelic,
    relicType: verified.data.relicType ?? evidence.relicType,
    serial: verified.data.serial ?? evidence.serial,
    team: evidence.team || verified.data.team,
    uniformLevel: evidence.uniformLevel,
    setConfidence: decision.setConfidence,
    verificationSources: verified.data.verificationSources,
    candidateSets: decision.candidateSets,
    needsBack: decision.needsBack,
    backReason: decision.reason,
    slabbed: evidence.slabbed || verified.data.slabbed,
    grader: evidence.grader ?? verified.data.grader,
    grade: evidence.grade ?? verified.data.grade,
    certNumber: evidence.certNumber ?? verified.data.certNumber,
    sportOrCategory: evidence.sportOrCategory === 'Other' ? verified.data.sportOrCategory : evidence.sportOrCategory,
  }

  if (input.kv && card.cardNumber && card.setName) {
    await input.kv.put(
      `verify:${card.setName}|${card.cardNumber}|${card.playerOrPokemon}`.toLowerCase(),
      JSON.stringify(card),
      { expirationTtl: 60 * 60 * 24 * 14 },
    )
  }

  return { card, ms: Date.now() - started }
}

function identificationFromEvidence(evidence: z.infer<typeof evidenceSchema>, hint: string): CardAnalysis['identification'] {
  const brand = evidence.brandText[0] || ''
  return {
    year: evidence.yearText,
    manufacturer: brand,
    setName: evidence.visibleSetText || hint,
    subsetInsert: null,
    cardNumber: evidence.cardNumber,
    playerOrPokemon: evidence.playerOrPokemon,
    officialParallel: null,
    printRun: evidence.serial?.includes('/') ? `/${evidence.serial.split('/').pop()}` : null,
    sportOrCategory: evidence.sportOrCategory,
    language: evidence.language,
    rarityArtType: null,
    isRookie: evidence.rcLogo,
    confidence: evidence.confidence,
    alternatives: [],
    slabbed: evidence.slabbed,
    grader: evidence.grader,
    grade: evidence.grade,
    certNumber: evidence.certNumber,
    isAuto: evidence.isAuto,
    autoType: null,
    isRelic: evidence.isRelic,
    relicType: evidence.relicType,
    serial: evidence.serial,
    variants: [],
    needsBack: !evidence.playerOrPokemon.trim(),
    backReason: !evidence.playerOrPokemon.trim() ? 'The player could not be identified from the front.' : null,
    setConfidence: evidence.confidence === 'high' && evidence.visibleSetText && evidence.yearText ? 'medium' : evidence.confidence === 'low' ? 'low' : 'medium',
    verificationSources: [],
    team: evidence.team,
    uniformLevel: evidence.uniformLevel,
    candidateSets: [],
    manualVerified: false,
  }
}

function canSearch(input: PipelineInput): boolean {
  return !input.searchBudget || input.searchBudget.left > 0
}

function takeSearch(input: PipelineInput): PipelineInput {
  if (input.searchBudget) input.searchBudget.left -= 1
  return input
}

async function fetchScanComps(input: PipelineInput, card: CardAnalysis['identification']) {
  try {
    const comps = await priceFromSoldSales(card, { ...(input.ebay ?? {}), XAI_API_KEY: input.ebay?.XAI_API_KEY || input.apiKey, RESEARCH_MODEL: input.researchModel, SLABORRAW_KV: input.kv })
    return { raw: comps.raw, psa9: comps.psa9, psa10: comps.psa10, confidence: comps.confidence, urls: comps.sourceUrls, notes: comps.marketNotes, citations: [] as string[], ms: 0 }
  } catch {
    return { raw: UNAVAILABLE_COMP, psa9: UNAVAILABLE_COMP, psa10: UNAVAILABLE_COMP, confidence: 'low' as const, urls: [], notes: [], citations: [], ms: 0 }
  }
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
    setConfidence: previous.setConfidence === 'high' ? previous.setConfidence : next.setConfidence,
    verificationSources: next.verificationSources?.length ? next.verificationSources : previous.verificationSources,
    candidateSets: next.candidateSets?.length ? next.candidateSets : previous.candidateSets,
    team: next.team || previous.team,
    uniformLevel: previous.uniformLevel !== 'unknown' ? previous.uniformLevel : next.uniformLevel,
  })
}

export function heldGradeLabel(card: { slabbed?: boolean; grader?: string | null; grade?: string | null }): string {
  if (!card.slabbed) return 'Raw'
  const grader = card.grader && card.grader !== 'other' ? card.grader : 'Graded'
  return `${grader} ${card.grade ?? ''}`.trim()
}

export async function fetchVariantComps(card: CardAnalysis['identification'], env: EbaySoldEnv) {
  return priceFromSoldSales(correctCardYear(card), env)
}

export async function fetchHeldPrice(env: EbaySoldEnv, card: import('./soldComps').SoldCard, gradeLabel: string) {
  const grade = /psa\s*10/i.test(gradeLabel) ? 'psa10' : /psa\s*9/i.test(gradeLabel) ? 'psa9' : 'raw'
  try {
    const sales = await fetchSoldSales(correctCardYear(card), grade, env)
    const prices = sales.map((sale) => sale.price)
    const average = prices.length ? Math.round((prices.reduce((sum, price) => sum + price, 0) / prices.length) * 100) / 100 : null
    return {
      comp: {
        average,
        saleCount: prices.length,
        sourceTag: 'exact' as const,
        estimationMethod: average == null ? 'No sales found' : null,
      },
      urls: sales.map((sale) => sale.url).filter(Boolean),
      notes: average == null ? ['No sales found'] : [],
      citations: [] as string[],
      ms: 0,
      unavailable: average == null,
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
