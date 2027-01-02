export type CompSourceTag = 'exact' | 'estimated'
export type Confidence = 'high' | 'medium' | 'low'
export type VerdictKind = 'GRADE' | 'BORDERLINE' | 'SELL_RAW' | 'HOLD_RAW'
export type CardStatus = 'queued' | 'analyzing' | 'done' | 'error'
export type AnalyzeStage = 'identifying' | 'checklist' | 'raw' | 'graded' | 'calculating'
export type SportOrCategory =
  | 'Baseball'
  | 'Football'
  | 'Basketball'
  | 'Hockey'
  | 'Soccer'
  | 'Pokemon'
  | 'Other'

export interface PriceComp {
  average: number | null
  saleCount: number
  sourceTag: CompSourceTag
  estimationMethod: string | null
}

export interface DecisionSteps {
  setGuess: string
  setQuestion: string | null
  playerName: string
  isBaseDesign: boolean
  insertOrSubset: string | null
  isParallel: boolean
  isNumbered: boolean
  serialText: string | null
  isAuto: boolean
  autoStyle: 'on-card' | 'sticker' | null
  color: string | null
  refractorPattern: string | null
}

export interface CardIdentification {
  year: string
  manufacturer: string
  setName: string
  subsetInsert: string | null
  cardNumber: string
  playerOrPokemon: string
  officialParallel: string | null
  printRun: string | null
  sportOrCategory: SportOrCategory
  language: string | null
  rarityArtType: string | null
  isRookie: boolean
  confidence: Confidence
  alternatives: string[]
  slabbed: boolean
  grader: 'PSA' | 'BGS' | 'SGC' | 'CGC' | 'TAG' | 'other' | null
  grade: string | null
  certNumber: string | null
  isAuto?: boolean
  autoType?: 'on-card' | 'sticker' | null
  isRelic?: boolean
  relicType?: 'patch' | 'relic' | 'memorabilia' | null
  serial?: string | null
  variants?: CardVariant[]
  needsBack?: boolean
  backReason?: string | null
  setConfidence?: Confidence
  verificationSources?: string[]
  team?: string
  uniformLevel?: 'pro' | 'college' | 'unknown'
  hedgeCardId?: string | null
  hedgeCert?: string | null
  hedgeGrader?: string | null
  candidateSets?: SetCandidate[]
  manualVerified?: boolean
  decisionSteps?: DecisionSteps | null
}

export interface SetCandidate {
  label: string
  year: string
  manufacturer: string
  setName: string
  subsetInsert: string | null
  cardNumber: string
  officialParallel: string | null
  printRun: string | null
  cardId?: string
  imageUrl?: string | null
  player?: string
  description?: string
  sportOrCategory?: SportOrCategory
}

export interface CardVariant {
  label: string
  officialParallel: string | null
  printRun: string | null
  subsetInsert: string | null
}

export interface PsaManualFields {
  year: string
  brandSet: string
  cardNumber: string
  playerVariety: string
  serialNumberedTo: string
}

export interface CardAnalysis {
  identification: CardIdentification
  psaEntryString: string
  psaManual: PsaManualFields
  comps: {
    raw: PriceComp
    psa9: PriceComp
    psa10: PriceComp
    confidence: Confidence
    sourceUrls: string[]
    marketNotes: string[]
  }
}

export interface RoiSettings {
  gradingFee: number
  shippingBuffer: number
  sellingFeePct: number
}

export interface RoiResult {
  netPsa10: number | null
  netPsa9: number | null
  totalCostBasis: number | null
  declaredValue: number | null
  recommendedTier: PsaTierRecommendation
  insuranceWarning: boolean
  insuranceWarningReason: string | null
}

export interface PsaTierRecommendation {
  name: string
  fee: number
  maxDeclaredValue: number
  reason: string
}

export interface VerdictResult {
  kind: VerdictKind
  label: string
  reason: string
}

export type HoldingKind = 'raw' | 'psa10' | 'psa9' | 'psa8' | 'other'

export type RawCondition = 'nm' | 'lp' | 'mp' | 'hp' | 'dmg'

export interface PricePoint {
  day: string
  value: number
}

export interface QueueCard {
  id: string
  status: CardStatus
  error: string | null
  images: string[]
  stockImage?: boolean
  pricePending?: boolean
  priceRequestId?: number
  soldSales?: Array<{ title: string; price: number | null; soldAt: string | null; url: string; platform: string }>
  priceSource?: string
  textOverride: string
  textOnly: string
  analysis: CardAnalysis | null
  example: boolean
  createdAt: number
  stage: AnalyzeStage | null
  stageLabel: string | null
  previewName: string | null
  previewIdentification: CardIdentification | null
  previewComps: Partial<CardAnalysis['comps']> | null
  awaitingBack: boolean
  holdingKind: HoldingKind
  holdingLabel: string
  quantity: number
  heldPrice: number | null
  priceUpdatedAt: number | null
  pricePoints: PricePoint[]
  needsPriceRefresh: boolean
  collectionKey: string | null
  condition: RawCondition
  lotName: string | null
  addedToCollection: boolean
  pregrade: PregradeResult | null
  pregradePending: boolean
  retakeGuidance: string[]
}

export interface PregradeResult {
  usable: boolean
  retakeGuidance: string[]
  centering: {
    frontLR: string
    frontTB: string
    backLR: string
    backTB: string
    score: number
    notes: string
  }
  corners: { score: number; notes: string }
  edges: { score: number; notes: string }
  surface: { score: number; notes: string }
  estimatedGrade: number | null
  rangeLow: number | null
  rangeHigh: number | null
  confidence: Confidence
  flaws: string[]
}

export interface AnalyzeRequest {
  images: string[]
  textOverride?: string
  textOnly?: string
  lockedSet?: { year: string; manufacturer: string; setName: string; sport: string; label: string }
  sessionSets?: Array<{ year: string; manufacturer: string; setName: string; sport: string; label: string; count: number }>
  cueMappings?: Array<{ cues: string; year: string; manufacturer: string; setName: string; sport: string; label: string }>
  backScan?: boolean
  slabMode?: boolean
}
