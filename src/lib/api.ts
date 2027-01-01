import { API_URL, PASSCODE_HEADER } from '../config'
import type { AnalyzeRequest, AnalyzeStage, CardAnalysis, CardIdentification } from '../types'

export class ApiError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

export class NeedsPickError extends ApiError {
  identification: CardIdentification
  constructor(identification: CardIdentification) {
    super('Pick the matching set', 200)
    this.identification = identification
  }
}

export class NeedsBackError extends ApiError {
  reason: string
  identification: CardIdentification | null
  constructor(reason: string, identification: CardIdentification | null) {
    super(reason, 200)
    this.reason = reason
    this.identification = identification
  }
}

export interface AnalyzeHandlers {
  onStage?: (stage: AnalyzeStage, label: string) => void
  onIdentified?: (name: string, identification: CardIdentification) => void
  onPartial?: (comps: Partial<CardAnalysis['comps']>) => void
}

export function isDemoQuery(): boolean {
  return new URLSearchParams(window.location.search).get('demo') === '1'
}

export async function verifyPasscode(passcode: string): Promise<'ok' | 'unauthorized' | 'unreachable'> {
  try {
    const response = await fetch(`${API_URL}/health`, {
      method: 'GET',
      headers: { [PASSCODE_HEADER]: passcode },
    })
    if (response.status === 401) return 'unauthorized'
    if (!response.ok) return 'unreachable'
    return 'ok'
  } catch {
    return 'unreachable'
  }
}

export interface SetSuggestion {
  label: string
  year: string
  manufacturer: string
  setName: string
  sport: string
}

export interface ChecklistHit {
  cardNumber: string
  playerOrPokemon: string
  subsetInsert: string | null
  parallels: Array<{ label: string; officialParallel: string | null; printRun: string | null; subsetInsert: string | null }>
}

export async function suggestSets(
  passcode: string,
  query: { q: string; sport?: string; player?: string; year?: string },
): Promise<SetSuggestion[]> {
  const params = new URLSearchParams()
  params.set('q', query.q)
  if (query.sport) params.set('sport', query.sport)
  if (query.player) params.set('player', query.player)
  if (query.year) params.set('year', query.year)
  const response = await fetch(`${API_URL}/sets/suggest?${params.toString()}`, {
    headers: { [PASSCODE_HEADER]: passcode },
  })
  const data = (await response.json().catch(() => null)) as { suggestions?: SetSuggestion[] } | null
  if (!response.ok) throw new ApiError('Set suggestions unavailable', response.status)
  return data?.suggestions ?? []
}

export interface SearchCard {
  id: string
  title: string
  year: string
  setName: string
  player: string
  cardNumber: string
  imageUrl: string | null
  price: number | null
  url: string | null
}

export interface RecentSale {
  title: string
  price: number | null
  soldAt: string | null
  url: string
  platform: string
}

export interface CertLookup {
  found: boolean
  grader: 'PSA' | 'CGC' | 'BGS' | 'SGC' | 'TAG'
  certNumber: string
  grade: string | null
  year: string
  setName: string
  player: string
  cardNumber: string
  variety: string | null
  imageUrl: string | null
  source: string
  error?: string
}

export async function searchCards(passcode: string, q: string): Promise<SearchCard[]> {
  const response = await fetch(`${API_URL}/cards/search?q=${encodeURIComponent(q)}`, {
    headers: { [PASSCODE_HEADER]: passcode },
  })
  const data = (await response.json().catch(() => null)) as { cards?: SearchCard[]; error?: string } | null
  if (!response.ok) throw new ApiError(data?.error || 'Search failed', response.status)
  return data?.cards ?? []
}

export async function fetchRecentSales(
  passcode: string,
  query: { year?: string; set?: string; player?: string; number?: string; variant?: string; grade?: string },
): Promise<RecentSale[]> {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) if (value) params.set(key, value)
  const response = await fetch(`${API_URL}/cards/sales?${params.toString()}`, {
    headers: { [PASSCODE_HEADER]: passcode },
  })
  const data = (await response.json().catch(() => null)) as { sales?: RecentSale[] } | null
  if (!response.ok) return []
  return data?.sales ?? []
}

export async function lookupCert(passcode: string, cert: string, grader: string): Promise<CertLookup> {
  const params = new URLSearchParams({ cert, grader })
  const response = await fetch(`${API_URL}/certs/lookup?${params.toString()}`, {
    headers: { [PASSCODE_HEADER]: passcode },
  })
  const data = (await response.json().catch(() => null)) as CertLookup | null
  if (!response.ok || !data) throw new ApiError(data?.error || 'Cert not found', response.status)
  return data
}

export async function lookupCardImage(
  passcode: string,
  query: { year?: string; set?: string; player?: string; number?: string; variant?: string; sport?: string },
): Promise<{ imageUrl: string | null; source: string | null }> {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (value) params.set(key, value)
  }
  const response = await fetch(`${API_URL}/cards/image?${params.toString()}`, {
    headers: { [PASSCODE_HEADER]: passcode },
  })
  const data = (await response.json().catch(() => null)) as { imageUrl?: string | null; source?: string | null } | null
  if (!response.ok) return { imageUrl: null, source: null }
  return { imageUrl: data?.imageUrl ?? null, source: data?.source ?? null }
}

export async function fetchSetParallels(
  passcode: string,
  query: { year?: string; manufacturer?: string; set?: string; sport?: string },
): Promise<import('../types').CardVariant[]> {
  const result = await fetchSetParallelDetails(passcode, query)
  return result.parallels
}

export async function fetchSetParallelDetails(
  passcode: string,
  query: { year?: string; manufacturer?: string; set?: string; sport?: string },
): Promise<{ parallels: import('../types').CardVariant[]; source: string | null }> {
  const params = new URLSearchParams()
  if (query.year) params.set('year', query.year)
  if (query.manufacturer) params.set('manufacturer', query.manufacturer)
  if (query.set) params.set('set', query.set)
  if (query.sport) params.set('sport', query.sport)
  const response = await fetch(`${API_URL}/sets/parallels?${params.toString()}`, {
    headers: { [PASSCODE_HEADER]: passcode },
  })
  const data = (await response.json().catch(() => null)) as { parallels?: import('../types').CardVariant[]; source?: string } | null
  if (!response.ok) return { parallels: [], source: null }
  return { parallels: data?.parallels ?? [], source: data?.source ?? null }
}

export async function suggestChecklistCard(
  passcode: string,
  query: { set: string; number: string; sport?: string; player?: string },
): Promise<ChecklistHit[]> {
  const params = new URLSearchParams(query as Record<string, string>)
  const response = await fetch(`${API_URL}/sets/card?${params.toString()}`, {
    headers: { [PASSCODE_HEADER]: passcode },
  })
  const data = (await response.json().catch(() => null)) as { cards?: ChecklistHit[]; error?: string } | null
  if (!response.ok) {
    const failed = data as { cards?: ChecklistHit[]; error?: string } | null
    throw new ApiError(failed?.error || 'Checklist lookup failed', response.status)
  }
  return data?.cards ?? []
}

export async function pregradeCard(passcode: string, images: string[]): Promise<import('../types').PregradeResult> {
  const response = await fetch(`${API_URL}/pregrade`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', [PASSCODE_HEADER]: passcode },
    body: JSON.stringify({ images }),
  })
  const data = (await response.json().catch(() => null)) as { pregrade?: import('../types').PregradeResult; error?: string } | null
  if (!response.ok || !data?.pregrade) throw new ApiError(data?.error || 'Pre-grade failed', response.status)
  return data.pregrade
}

export async function ebayStatus(passcode: string, syncKey: string): Promise<{ connected: boolean; configured: boolean; env: string }> {
  const response = await fetch(`${API_URL}/ebay/status`, {
    headers: { [PASSCODE_HEADER]: passcode, 'X-Sync-Key': syncKey },
  })
  const data = (await response.json().catch(() => null)) as { connected?: boolean; configured?: boolean; env?: string; error?: string } | null
  if (!response.ok) throw new ApiError(data?.error || 'eBay status unavailable', response.status)
  return { connected: Boolean(data?.connected), configured: Boolean(data?.configured), env: data?.env || 'sandbox' }
}

export async function ebayConnectUrl(passcode: string, syncKey: string): Promise<string> {
  const response = await fetch(`${API_URL}/ebay/connect`, {
    method: 'POST',
    headers: { [PASSCODE_HEADER]: passcode, 'X-Sync-Key': syncKey },
  })
  const data = (await response.json().catch(() => null)) as { url?: string; error?: string } | null
  if (!response.ok || !data?.url) throw new ApiError(data?.error || 'Could not start eBay sign-in', response.status)
  return data.url
}

export interface EbayPolicies {
  fulfillment: Array<{ id: string; name: string }>
  payment: Array<{ id: string; name: string }>
  returns: Array<{ id: string; name: string }>
  locations: Array<{ id: string; name: string }>
}

export async function ebayPolicies(passcode: string, syncKey: string): Promise<EbayPolicies> {
  const response = await fetch(`${API_URL}/ebay/policies`, {
    headers: { [PASSCODE_HEADER]: passcode, 'X-Sync-Key': syncKey },
  })
  const data = (await response.json().catch(() => null)) as (EbayPolicies & { error?: string }) | null
  if (!response.ok || !data) throw new ApiError(data?.error || 'Could not load eBay policies', response.status)
  return data
}

export async function publishEbayListing(passcode: string, syncKey: string, listing: unknown): Promise<{ listingId: string }> {
  const response = await fetch(`${API_URL}/ebay/publish`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', [PASSCODE_HEADER]: passcode, 'X-Sync-Key': syncKey },
    body: JSON.stringify(listing),
  })
  const data = (await response.json().catch(() => null)) as { listingId?: string; error?: string } | null
  if (!response.ok) throw new ApiError(data?.error || 'eBay publish failed', response.status)
  return { listingId: data?.listingId || '' }
}

export async function repriceCard(passcode: string, identification: CardIdentification): Promise<CardAnalysis['comps'] & { sales?: RecentSale[]; source?: string }> {
  const { priceOnDevice, recordWorkerPricingDebug, deviceDebugGrades } = await import('./deviceSold')
  const device = await priceOnDevice(identification)
  if (device) return device
  const deviceGrades = deviceDebugGrades()
  const response = await fetch(`${API_URL}/reprice`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      [PASSCODE_HEADER]: passcode,
    },
    body: JSON.stringify({ identification }),
  })
  const data = (await response.json().catch(() => null)) as { comps?: CardAnalysis['comps'] & { sales?: RecentSale[]; source?: string }; error?: string } | null
  if (!response.ok || !data?.comps) throw new ApiError(data?.error || 'Pricing failed. Tap Retry.', response.status)
  const source = data.comps.source === 'ebay-insights' ? 'eBay sold' : data.comps.raw.saleCount ? 'eBay sold (via search)' : undefined
  const workerDebug = (data.comps as { debug?: import('./deviceSold').WorkerPricingDebug[] }).debug
  recordWorkerPricingDebug(identification, (data.comps.sales ?? []) as Array<{ title: string; price: number; soldAt: string | null; url: string; platform: string }>, source ?? data.comps.source ?? 'worker', workerDebug, deviceGrades)
  return { ...data.comps, source }
}

export async function analyzeCard(
  passcode: string,
  payload: AnalyzeRequest & { cacheKey?: string },
  handlers: AnalyzeHandlers = {},
): Promise<CardAnalysis> {
  const response = await fetch(`${API_URL}/analyze`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/x-ndjson',
      [PASSCODE_HEADER]: passcode,
    },
    body: JSON.stringify(payload),
  })

  if (response.status === 401) throw new ApiError('Passcode rejected', 401)

  const contentType = response.headers.get('Content-Type') || ''
  if (contentType.includes('ndjson') && response.body) {
    return readNdjson(response, handlers)
  }

  const data = (await response.json().catch(() => null)) as
    | { analysis?: CardAnalysis; error?: string; needsBack?: boolean; needsPick?: boolean; reason?: string; identification?: CardIdentification }
    | null
  if (data?.needsBack) throw new NeedsBackError(data.reason || 'Scan the back for card # and set', data.identification ?? null)
  if (data?.needsPick && data.identification) throw new NeedsPickError(data.identification)
  if (!response.ok || !data?.analysis) {
    throw new ApiError(data?.error || `Analyze failed (${response.status})`, response.status)
  }
  return data.analysis
}

async function readNdjson(response: Response, handlers: AnalyzeHandlers): Promise<CardAnalysis> {
  const reader = response.body!.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let analysis: CardAnalysis | null = null
  let error: string | null = null
  let needsBack: NeedsBackError | null = null
  let needsPick: NeedsPickError | null = null

  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop() ?? ''
    for (const line of lines) {
      if (!line.trim()) continue
      const event = JSON.parse(line) as {
        type: string
        stage?: AnalyzeStage
        label?: string
        name?: string
        identification?: CardIdentification
        comps?: Partial<CardAnalysis['comps']>
        analysis?: CardAnalysis
        error?: string
        reason?: string
      }
      if (event.type === 'stage' && event.stage) handlers.onStage?.(event.stage, event.label || event.stage)
      if (event.type === 'identified' && event.name && event.identification) {
        handlers.onIdentified?.(event.name, event.identification)
      }
      if (event.type === 'partial' && event.comps) handlers.onPartial?.(event.comps)
      if (event.type === 'done' && event.analysis) analysis = event.analysis
      if (event.type === 'needsBack') {
        needsBack = new NeedsBackError(event.reason || 'Scan the back for card # and set', event.identification ?? null)
      }
      if (event.type === 'needsPick' && event.identification) {
        needsPick = new NeedsPickError(event.identification)
      }
      if (event.type === 'error') error = event.error || 'Analysis failed'
    }
  }

  if (needsBack) throw needsBack
  if (needsPick) throw needsPick
  if (error) throw new ApiError(error, response.status || 502)
  if (!analysis) throw new ApiError('Analysis stream ended without a result', 502)
  return analysis
}

export interface OpportunityStatus {
  browseConfigured: boolean
  browseOk: boolean
  browseError: string | null
  ebayEnv: string
  insightsLikely?: boolean
  dealsReady?: boolean
}

export async function fetchOpportunityStatus(passcode: string): Promise<OpportunityStatus> {
  const response = await fetch(`${API_URL}/opportunities/status`, {
    headers: { [PASSCODE_HEADER]: passcode },
  })
  const data = (await response.json().catch(() => null)) as (OpportunityStatus & { error?: string }) | null
  if (!response.ok || !data) throw new ApiError(data?.error || 'Opportunity status unavailable', response.status)
  return data
}

export async function scanOpportunityPlayer(
  passcode: string,
  body: { player: string; sport: 'NFL' | 'NBA' | 'MLB'; hold: 'raw' | 'slab'; minPrice?: number },
): Promise<import('../../worker/src/opportunities').OpportunityScanResult> {
  const response = await fetch(`${API_URL}/opportunities/scan`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', [PASSCODE_HEADER]: passcode },
    body: JSON.stringify(body),
  })
  const data = (await response.json().catch(() => null)) as (import('../../worker/src/opportunities').OpportunityScanResult & { error?: string }) | null
  if (response.status === 404) throw new ApiError('Worker does not have the Opportunities scanner yet. Redeploy the Worker.', 404)
  if (!response.ok || !data) throw new ApiError(data?.error || 'Opportunity scan failed', response.status)
  return data
}

export async function fetchDealsFeed(
  passcode: string,
  sport: 'NFL' | 'NBA' | 'MLB',
  signal?: AbortSignal,
): Promise<import('../../worker/src/dealsFeed').SportFeed> {
  const response = await fetch(`${API_URL}/feed?sport=${encodeURIComponent(sport)}`, {
    headers: { [PASSCODE_HEADER]: passcode },
    signal,
  })
  const data = (await response.json().catch(() => null)) as (import('../../worker/src/dealsFeed').SportFeed & { error?: string }) | null
  if (!response.ok || !data) throw new ApiError(data?.error || 'Could not load the deals feed', response.status)
  return data
}
