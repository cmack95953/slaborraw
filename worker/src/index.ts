import { analyzeRequestSchema, cardAnalysisSchema, type CardAnalysis } from './schema'
import { DEFAULT_IDENTIFY_MODEL, DEFAULT_RESEARCH_MODEL } from './models'
import { runPipeline, fetchVariantComps, NeedsBackSignal, NeedsPickSignal, type PipelineEvent } from './pipeline'
import { handleHistory } from './history'
import { refreshStoredCard } from './refresh'
import { rankSets, sportsNamedInQuery, type SetSuggestion } from './setCatalog'
import { lookupCardImage } from './cardImage'
import { recentSales, searchCards } from './cardSearch'
import { lookupCert } from './certLookup'
import { lookupSetParallelDetails } from './setParallels'
import { callGrok, extractJson } from './xai'
import { friendlyXaiError, looksLikeRawProviderError } from './xaiError'
import { runPregrade } from './pregrade'
import {
  ebayAuthorizeUrl,
  ebayConfigured,
  ebayPolicies,
  ebayStatus,
  finishEbayOAuth,
  publishEbayListing,
  saveEbayState,
  type EbayListingInput,
} from './ebay'
import { probeEbayBrowse } from './ebayBrowse'
import { scanPlayerOpportunities } from './opportunities'
import { readSportFeed, runFeedStep, buildSections, type SportFeed, type FeedTile } from './dealsFeed'

const MAX_BODY_BYTES = 10 * 1024 * 1024
const MAX_IMAGE_CHARS = 2_800_000
const RATE_LIMIT = 40
const RATE_WINDOW_MS = 60_000

interface Env {
  XAI_API_KEY: string
  APP_PASSCODE: string
  MODEL?: string
  IDENTIFY_MODEL?: string
  RESEARCH_MODEL?: string
  ALLOWED_ORIGINS?: string
  SLABORRAW_KV?: KVNamespace
  EBAY_CLIENT_ID?: string
  EBAY_CLIENT_SECRET?: string
  EBAY_RU_NAME?: string
  EBAY_ENV?: string
  PSA_API_TOKEN?: string
}

const hits = new Map<string, number[]>()

export default {
  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(runFeedStep(env).then(() => undefined))
  },
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const origin = request.headers.get('Origin')
    const cors = corsHeaders(origin, env)

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors })
    }

    const url = new URL(request.url)

    if (url.pathname.startsWith('/history')) {
      const auth = await authorize(request, env)
      if (!auth.ok) return json({ error: 'Unauthorized' }, 401, cors)
      if (url.pathname === '/history/refresh' && request.method === 'POST') {
        const syncKey = request.headers.get('X-Sync-Key') || ''
        const body = (await request.json().catch(() => null)) as { id?: string } | null
        if (syncKey.length < 32 || !body?.id || !env.SLABORRAW_KV) return json({ error: 'Invalid refresh' }, 400, cors)
        const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(syncKey))
        const hash = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
        const result = await refreshStoredCard(env, hash, `h:${hash}:${body.id}`)
        if (!result.ok) return json({ error: result.error, remaining: result.remaining }, result.status, cors)
        return json({ ok: true, card: result.card, remaining: result.remaining }, 200, cors)
      }
      const historyResponse = await handleHistory(request, env, url, cors)
      if (historyResponse) return historyResponse
    }

    if (url.pathname === '/health' && request.method === 'GET') {
      const auth = await authorize(request, env)
      if (!auth.ok) return json({ error: 'Unauthorized' }, 401, cors)
      return json(
        {
          ok: true,
          identifyModel: env.IDENTIFY_MODEL || DEFAULT_IDENTIFY_MODEL,
          researchModel: env.RESEARCH_MODEL || env.MODEL || DEFAULT_RESEARCH_MODEL,
          apiVersion: 'grade-ebay-v7',
        },
        200,
        cors,
      )
    }

    if (url.pathname === '/pregrade' && request.method === 'POST') {
      const auth = await authorize(request, env)
      if (!auth.ok) return json({ error: 'Unauthorized' }, 401, cors)
      if (!env.XAI_API_KEY) return json({ error: 'Worker is missing XAI_API_KEY' }, 500, cors)
      const body = (await request.json().catch(() => null)) as { images?: string[] } | null
      const images = body?.images ?? []
      if (images.length < 2) return json({ error: 'Front and back photos are required' }, 400, cors)
      if (images.some((image) => image.length > MAX_IMAGE_CHARS || !image.startsWith('data:image/'))) {
        return json({ error: 'Images must be data URLs within the size limit' }, 400, cors)
      }
      try {
        const pregrade = await runPregrade({
          apiKey: env.XAI_API_KEY,
          model: env.IDENTIFY_MODEL || DEFAULT_IDENTIFY_MODEL,
          images,
        })
        return json({ pregrade }, 200, cors)
      } catch (error) {
        return json({ error: error instanceof Error ? error.message : 'Pre-grade failed' }, 502, cors)
      }
    }

    if (url.pathname === '/ebay/callback' && request.method === 'GET') {
      const code = url.searchParams.get('code') || ''
      const state = url.searchParams.get('state') || ''
      try {
        if (!code || !state) throw new Error('eBay did not return an authorization code')
        await finishEbayOAuth(env, code, state)
        return new Response('<!doctype html><title>eBay connected</title><p>eBay is connected. You can return to SlabOrRaw.</p>', {
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        })
      } catch (error) {
        const message = error instanceof Error ? error.message : 'eBay sign-in failed'
        return new Response(`<!doctype html><title>eBay sign-in failed</title><p>${message}</p>`, {
          status: 400,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        })
      }
    }

    if (url.pathname.startsWith('/ebay/')) {
      const auth = await authorize(request, env)
      if (!auth.ok) return json({ error: 'Unauthorized' }, 401, cors)
      const syncKey = request.headers.get('X-Sync-Key') || ''
      if (syncKey.length < 32 || !env.SLABORRAW_KV) return json({ error: 'Missing sync key' }, 400, cors)
      const syncHash = await sha256Hex(syncKey)

      if (url.pathname === '/ebay/status' && request.method === 'GET') {
        return json(await ebayStatus(env, syncHash), 200, cors)
      }
      if (url.pathname === '/ebay/connect' && request.method === 'POST') {
        if (!ebayConfigured(env)) return json({ error: 'eBay is not configured' }, 503, cors)
        const state = crypto.randomUUID()
        await saveEbayState(env, state, syncHash)
        return json({ url: ebayAuthorizeUrl(env, state) }, 200, cors)
      }
      if (url.pathname === '/ebay/policies' && request.method === 'GET') {
        try {
          return json(await ebayPolicies(env, syncHash), 200, cors)
        } catch (error) {
          return json({ error: error instanceof Error ? error.message : 'Could not load eBay policies' }, 502, cors)
        }
      }
      if (url.pathname === '/ebay/publish' && request.method === 'POST') {
        const listing = (await request.json().catch(() => null)) as EbayListingInput | null
        if (!listing?.title || !listing.price || !listing.fulfillmentPolicyId || !listing.paymentPolicyId || !listing.returnPolicyId || !listing.merchantLocationKey) {
          return json({ error: 'Confirm the title, price, policies, and location before publishing' }, 400, cors)
        }
        try {
          return json(await publishEbayListing(env, syncHash, listing), 200, cors)
        } catch (error) {
          return json({ error: error instanceof Error ? error.message : 'eBay publish failed' }, 502, cors)
        }
      }
    }

    if (url.pathname === '/sets/suggest' && request.method === 'GET') {
      const auth = await authorize(request, env)
      if (!auth.ok) return json({ error: 'Unauthorized' }, 401, cors)
      const q = (url.searchParams.get('q') || '').trim().slice(0, 80)
      const sport = (url.searchParams.get('sport') || '').trim().slice(0, 24)
      const player = (url.searchParams.get('player') || '').trim().slice(0, 60)
      const year = (url.searchParams.get('year') || '').trim().slice(0, 8)
      if (q.length < 2) return json({ suggestions: [] }, 200, cors)
      const cacheKey = `setsuggest2:${q.toLowerCase()}|${sport}|${year}`
      const cached = env.SLABORRAW_KV ? await env.SLABORRAW_KV.get(cacheKey) : null
      if (cached) {
        const parsed = JSON.parse(cached) as SetSuggestion[]
        if (parsed.length) return json({ suggestions: parsed }, 200, cors)
      }
      const typedSport = sportsNamedInQuery(q)[0] || ''
      const sportHint = typedSport || sport
      let suggestions = rankSets(q, { sport: sportHint, year, player })
      if (suggestions.length < 3 && env.XAI_API_KEY) {
        suggestions = await fallbackSets(env, q, sportHint, year, suggestions)
      }
      if (typedSport) suggestions = suggestions.filter((item) => item.sport.toLowerCase() === typedSport.toLowerCase())
      if (env.SLABORRAW_KV && suggestions.length) {
        await env.SLABORRAW_KV.put(cacheKey, JSON.stringify(suggestions), { expirationTtl: 60 * 60 * 24 })
      }
      return json({ suggestions }, 200, cors)
    }

    if (url.pathname === '/certs/lookup' && request.method === 'GET') {
      const auth = await authorize(request, env)
      if (!auth.ok) return json({ error: 'Unauthorized' }, 401, cors)
      try {
        const result = await lookupCert({
          cert: url.searchParams.get('cert') || '',
          grader: url.searchParams.get('grader'),
        }, env)
        return json(result, 200, cors)
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Cert not found'
        return json({ found: false, error: message }, 200, cors)
      }
    }

    if (url.pathname === '/cards/search' && request.method === 'GET') {
      const auth = await authorize(request, env)
      if (!auth.ok) return json({ error: 'Unauthorized' }, 401, cors)
      const q = (url.searchParams.get('q') || '').trim().slice(0, 80)
      const cards = await searchCards(q, env)
      return json({ cards }, 200, cors)
    }

    if (url.pathname === '/cards/sales' && request.method === 'GET') {
      const auth = await authorize(request, env)
      if (!auth.ok) return json({ error: 'Unauthorized' }, 401, cors)
      const sales = await recentSales({
        year: (url.searchParams.get('year') || '').trim().slice(0, 8),
        set: (url.searchParams.get('set') || '').trim().slice(0, 80),
        player: (url.searchParams.get('player') || '').trim().slice(0, 60),
        number: (url.searchParams.get('number') || '').trim().slice(0, 24),
        variant: (url.searchParams.get('variant') || '').trim().slice(0, 40),
        grade: (url.searchParams.get('grade') || '').trim().slice(0, 24),
      }, env)
      return json({ sales }, 200, cors)
    }

    if (url.pathname === '/cards/image' && request.method === 'GET') {
      const auth = await authorize(request, env)
      if (!auth.ok) return json({ error: 'Unauthorized' }, 401, cors)
      const image = await lookupCardImage({
        year: (url.searchParams.get('year') || '').trim().slice(0, 8),
        set: (url.searchParams.get('set') || '').trim().slice(0, 80),
        player: (url.searchParams.get('player') || '').trim().slice(0, 60),
        number: (url.searchParams.get('number') || '').trim().slice(0, 24),
        variant: (url.searchParams.get('variant') || '').trim().slice(0, 40),
        sport: (url.searchParams.get('sport') || '').trim().slice(0, 24),
      }, env)
      return json(image, 200, cors)
    }

    if (url.pathname === '/sets/parallels' && request.method === 'GET') {
      const auth = await authorize(request, env)
      if (!auth.ok) return json({ error: 'Unauthorized' }, 401, cors)
      const lookup = await lookupSetParallelDetails({
        year: (url.searchParams.get('year') || '').trim().slice(0, 8),
        manufacturer: (url.searchParams.get('manufacturer') || '').trim().slice(0, 40),
        setName: (url.searchParams.get('set') || '').trim().slice(0, 80),
        sport: (url.searchParams.get('sport') || '').trim().slice(0, 24),
      }, env)
      return json({ parallels: lookup.parallels, source: lookup.source }, 200, cors)
    }

    if (url.pathname === '/sets/card' && request.method === 'GET') {
      const auth = await authorize(request, env)
      if (!auth.ok) return json({ error: 'Unauthorized' }, 401, cors)
      const set = (url.searchParams.get('set') || '').trim().slice(0, 80)
      const number = (url.searchParams.get('number') || '').trim().slice(0, 24)
      const sport = (url.searchParams.get('sport') || '').trim().slice(0, 24)
      const player = (url.searchParams.get('player') || '').trim().slice(0, 60)
      if (!set || !number) return json({ cards: [] }, 200, cors)
      const cacheKey = `setcard:${set.toLowerCase()}|${number.toLowerCase()}|${player.toLowerCase()}`
      const cached = env.SLABORRAW_KV ? await env.SLABORRAW_KV.get(cacheKey) : null
      if (cached) return json({ cards: JSON.parse(cached) }, 200, cors)
      const cards = env.XAI_API_KEY ? await lookupChecklistCard(env, set, number, sport, player) : []
      if (env.SLABORRAW_KV && cards.length) await env.SLABORRAW_KV.put(cacheKey, JSON.stringify(cards), { expirationTtl: 60 * 60 * 24 * 14 })
      return json({ cards }, 200, cors)
    }

    if (url.pathname === '/feed' && request.method === 'GET') {
      const auth = await authorize(request, env)
      if (!auth.ok) return json({ error: 'Unauthorized' }, 401, cors)
      const sportParam = url.searchParams.get('sport')
      const sport = sportParam === 'NBA' || sportParam === 'MLB' || sportParam === 'NFL' ? sportParam : null
      if (!sport) return json({ error: 'sport must be NFL, NBA or MLB' }, 400, cors)
      const feed = await readSportFeed(env, sport)
      if (!feed) return json({ sport, updatedAt: null, playersTotal: 0, playersCovered: 0, holds: { raw: { sections: [] }, slab: { sections: [] } } }, 200, cors)
      // Drop auctions that ended or now fall outside the 6 hour window since the feed was built.
      const now = Date.now()
      const fresh: SportFeed = { ...feed, holds: { raw: { sections: [] }, slab: { sections: [] } } }
      for (const hold of ['raw', 'slab'] as const) {
        const tiles = new Map<string, FeedTile>()
        for (const section of feed.holds[hold]?.sections ?? []) for (const tile of section.items) tiles.set(tile.id, tile)
        fresh.holds[hold] = { sections: buildSections([...tiles.values()], now) }
      }
      return json(fresh, 200, cors)
    }

    if (url.pathname === '/feed/refresh' && request.method === 'POST') {
      const auth = await authorize(request, env)
      if (!auth.ok) return json({ error: 'Unauthorized' }, 401, cors)
      try {
        const result = await runFeedStep(env)
        return json(result, 200, cors)
      } catch (error) {
        return json({ error: error instanceof Error ? error.message : 'Feed refresh failed' }, 502, cors)
      }
    }

    if (url.pathname === '/opportunities/status' && request.method === 'GET') {
      const auth = await authorize(request, env)
      if (!auth.ok) return json({ error: 'Unauthorized' }, 401, cors)
      const browse = await probeEbayBrowse(env)
      return json({
        browseConfigured: browse.configured,
        browseOk: browse.ok,
        browseError: browse.error,
        ebayEnv: env.EBAY_ENV === 'production' ? 'production' : 'sandbox',
        insightsLikely: false,
        dealsReady: browse.ok && env.EBAY_ENV === 'production',
      }, 200, cors)
    }

    if (url.pathname === '/opportunities/scan' && request.method === 'POST') {
      const auth = await authorize(request, env)
      if (!auth.ok) return json({ error: 'Unauthorized' }, 401, cors)
      const ip = request.headers.get('CF-Connecting-IP') || 'unknown'
      if (!allowOpportunityRequest(ip)) return json({ error: 'Rate limit exceeded. Try again in a minute.' }, 429, cors)
      const body = (await request.json().catch(() => null)) as { player?: string; sport?: string; hold?: string; minPrice?: number } | null
      const player = (body?.player || '').trim().slice(0, 60)
      const sport = body?.sport === 'NBA' || body?.sport === 'MLB' || body?.sport === 'NFL' ? body.sport : null
      const hold = body?.hold === 'slab' || body?.hold === 'raw' ? body.hold : null
      if (!player || !sport || !hold) return json({ error: 'Player, sport, and Raw or Slabs are required' }, 400, cors)
      try {
        const result = await scanPlayerOpportunities(env, { player, sport, hold, minPrice: body?.minPrice })
        return json(result, 200, cors)
      } catch (error) {
        return json({ error: error instanceof Error ? error.message : 'Opportunity scan failed' }, 502, cors)
      }
    }

    if (url.pathname === '/reprice' && request.method === 'POST') {
      const auth = await authorize(request, env)
      if (!auth.ok) return json({ error: 'Unauthorized' }, 401, cors)
      const ip = request.headers.get('CF-Connecting-IP') || 'unknown'
      if (!allowRequest(ip)) return json({ error: 'Rate limit exceeded. Try again in a minute.' }, 429, cors)
      const body = (await request.json().catch(() => null)) as { identification?: CardAnalysis['identification'] } | null
      if (!body?.identification) return json({ error: 'Missing identification' }, 400, cors)
      try {
        const priced = await fetchVariantComps(body.identification, env)
        const { sales, ...comps } = priced
        return json({ comps: { ...comps, sales } }, 200, cors)
      } catch (error) {
        const rawMessage = error instanceof Error ? error.message : 'Reprice failed'
        return json({ error: friendlyXaiError(502, rawMessage) }, 502, cors)
      }
    }

    if (url.pathname === '/analyze' && request.method === 'POST') {
      const auth = await authorize(request, env)
      if (!auth.ok) return json({ error: 'Unauthorized' }, 401, cors)

      const ip = request.headers.get('CF-Connecting-IP') || 'unknown'
      if (!allowRequest(ip)) {
        return json({ error: 'Rate limit exceeded. Try again in a minute.' }, 429, cors)
      }

      const length = Number(request.headers.get('Content-Length') || '0')
      if (length > MAX_BODY_BYTES) {
        return json({ error: 'Upload too large' }, 413, cors)
      }

      let raw: unknown
      try {
        raw = await request.json()
      } catch {
        return json({ error: 'Invalid JSON body' }, 400, cors)
      }

      const parsed = analyzeRequestSchema.safeParse(raw)
      if (!parsed.success) {
        return json({ error: 'Invalid analyze payload' }, 400, cors)
      }

      const { images, textOverride, textOnly, lockedSet, sessionSets, cueMappings, backScan } = parsed.data
      const cacheKey = typeof (raw as { cacheKey?: unknown }).cacheKey === 'string'
        ? `v10:${(raw as { cacheKey: string }).cacheKey.slice(0, 120)}`
        : ''

      if (!images.length && !textOnly?.trim() && !textOverride?.trim()) {
        return json({ error: 'Provide at least one image or card details' }, 400, cors)
      }
      if (images.some((image) => image.length > MAX_IMAGE_CHARS)) {
        return json({ error: 'One or more images exceed the size limit' }, 413, cors)
      }
      if (images.some((image) => !image.startsWith('data:image/'))) {
        return json({ error: 'Images must be data URLs' }, 400, cors)
      }
      if (!env.XAI_API_KEY) {
        return json({ error: 'Worker is missing XAI_API_KEY' }, 500, cors)
      }

      const wantsStream = (request.headers.get('Accept') || '').includes('application/x-ndjson')
      const cached = cacheKey ? await readCache(cacheKey) : null
      if (cached) {
        if (!wantsStream) return json({ analysis: cached, cached: true }, 200, cors)
        return streamEvents(cors, async (emit) => {
          emit({ type: 'done', analysis: cached })
        })
      }

      const input = {
        apiKey: env.XAI_API_KEY,
        identifyModel: env.IDENTIFY_MODEL || DEFAULT_IDENTIFY_MODEL,
        researchModel: env.RESEARCH_MODEL || env.MODEL || DEFAULT_RESEARCH_MODEL,
        images,
        textOverride,
        textOnly,
        cacheKey,
        kv: env.SLABORRAW_KV,
        searchBudget: { left: 3 },
        ebay: env,
        lockedSet,
        sessionSets,
        cueMappings,
        backScan,
      }

      if (!wantsStream) {
        try {
          const analysis = await runPipeline(input, () => undefined)
          if (cacheKey) ctx.waitUntil(writeCache(cacheKey, analysis))
          return json({ analysis }, 200, cors)
        } catch (error) {
          if (error instanceof NeedsBackSignal) {
            return json({ needsBack: true, reason: error.reason, identification: error.identification }, 200, cors)
          }
          if (error instanceof NeedsPickSignal) {
            return json({ needsPick: true, identification: error.identification }, 200, cors)
          }
          const rawMessage = error instanceof Error ? error.message : 'Analysis failed'
          const message = looksLikeRawProviderError(rawMessage) ? friendlyXaiError(402, rawMessage) : rawMessage
          return json({ error: message }, 502, cors)
        }
      }

      return streamEvents(cors, async (emit) => {
        try {
          const analysis = await runPipeline(input, emit)
          if (cacheKey) ctx.waitUntil(writeCache(cacheKey, analysis))
        } catch (error) {
          if (error instanceof NeedsBackSignal) {
            emit({ type: 'needsBack', reason: error.reason, identification: error.identification })
            return
          }
          if (error instanceof NeedsPickSignal) {
            emit({ type: 'needsPick', identification: error.identification })
            return
          }
          const rawMessage = error instanceof Error ? error.message : 'Analysis failed'
          const message = looksLikeRawProviderError(rawMessage) ? friendlyXaiError(402, rawMessage) : rawMessage
          emit({ type: 'error', error: message })
        }
      })
    }

    return json({ error: 'Not found' }, 404, cors)
  },
} satisfies ExportedHandler<Env>

function streamEvents(cors: HeadersInit, work: (emit: (event: PipelineEvent) => void) => Promise<void>): Response {
  const { readable, writable } = new TransformStream()
  const writer = writable.getWriter()
  const encoder = new TextEncoder()

  const emit = (event: PipelineEvent) => {
    void writer.write(encoder.encode(`${JSON.stringify(event)}\n`))
  }

  void work(emit).finally(() => {
    void writer.close()
  })

  return new Response(readable, {
    headers: {
      ...cors,
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  })
}

async function readCache(key: string): Promise<CardAnalysis | null> {
  try {
    const hit = await caches.default.match(cacheRequest(key))
    if (!hit) return null
    const parsed = cardAnalysisSchema.safeParse(await hit.json())
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

async function writeCache(key: string, analysis: unknown): Promise<void> {
  try {
    await caches.default.put(
      cacheRequest(key),
      new Response(JSON.stringify(analysis), {
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'max-age=86400' },
      }),
    )
  } catch {
    // Cache is best-effort on the free plan.
  }
}

async function fallbackSets(
  env: Env,
  q: string,
  sport: string,
  year: string,
  existing: SetSuggestion[],
): Promise<SetSuggestion[]> {
  try {
    const result = await callGrok({
      apiKey: env.XAI_API_KEY,
      model: env.RESEARCH_MODEL || env.MODEL || DEFAULT_RESEARCH_MODEL,
      system: 'Suggest real trading card sets that match the query. Use web search. Return JSON only: {"suggestions":[{"label":"2026 Topps Chrome Football","year":"2026","manufacturer":"Topps","setName":"Chrome","sport":"Football"}]}. Max 6. Do not invent sets.',
      text: `Query: ${q}\nSport: ${sport || 'unknown'}\nYear guess: ${year || 'unknown'}`,
      search: true,
      format: {
        name: 'set_suggest',
        schema: {
          type: 'object',
          additionalProperties: false,
          required: ['suggestions'],
          properties: {
            suggestions: {
              type: 'array',
              items: {
                type: 'object',
                additionalProperties: false,
                required: ['label', 'year', 'manufacturer', 'setName', 'sport'],
                properties: {
                  label: { type: 'string' },
                  year: { type: 'string' },
                  manufacturer: { type: 'string' },
                  setName: { type: 'string' },
                  sport: { type: 'string' },
                },
              },
            },
          },
        },
      },
    })
    const parsed = JSON.parse(extractJson(result.text) || '{}') as { suggestions?: SetSuggestion[] }
    const merged = [...existing]
    for (const item of parsed.suggestions ?? []) {
      if (item?.label && !merged.some((row) => row.label === item.label)) merged.push(item)
    }
    return merged.slice(0, 8)
  } catch {
    return existing
  }
}

async function lookupChecklistCard(env: Env, set: string, number: string, sport: string, player: string) {
  try {
    const result = await callGrok({
      apiKey: env.XAI_API_KEY,
      model: env.RESEARCH_MODEL || env.MODEL || DEFAULT_RESEARCH_MODEL,
      system: 'Look up this checklist card. Use web search. Return JSON only: {"cards":[{"cardNumber":"4","playerOrPokemon":"Name","subsetInsert":null,"parallels":[{"label":"Orange Refractor /25","officialParallel":"Orange Refractor","printRun":"/25","subsetInsert":null}]}]}. Include the matching player and the official parallels for that set and number.',
      text: `Set: ${set}\nCard number: ${number}\nSport: ${sport}\nPlayer context: ${player}`,
      search: true,
      format: {
        name: 'set_card',
        schema: {
          type: 'object',
          additionalProperties: false,
          required: ['cards'],
          properties: {
            cards: {
              type: 'array',
              items: {
                type: 'object',
                additionalProperties: false,
                required: ['cardNumber', 'playerOrPokemon', 'subsetInsert', 'parallels'],
                properties: {
                  cardNumber: { type: 'string' },
                  playerOrPokemon: { type: 'string' },
                  subsetInsert: { type: ['string', 'null'] },
                  parallels: {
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
                },
              },
            },
          },
        },
      },
    })
    const parsed = JSON.parse(extractJson(result.text) || '{}') as { cards?: unknown[] }
    return Array.isArray(parsed.cards) ? parsed.cards.slice(0, 4) : []
  } catch {
    return []
  }
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

function cacheRequest(key: string): Request {
  return new Request(`https://slaborraw-cache.internal/${encodeURIComponent(key)}`)
}

async function authorize(request: Request, env: Env): Promise<{ ok: boolean }> {
  const provided = request.headers.get('X-App-Passcode') || ''
  if (!env.APP_PASSCODE) return { ok: false }
  return { ok: await secretsEqual(provided, env.APP_PASSCODE) }
}

async function secretsEqual(a: string, b: string): Promise<boolean> {
  const encoder = new TextEncoder()
  const left = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(a)))
  const right = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(b)))
  let diff = 0
  for (let i = 0; i < left.length; i += 1) diff |= left[i] ^ right[i]
  return diff === 0 && a.length === b.length
}

const opportunityHits = new Map<string, number[]>()

function allowOpportunityRequest(ip: string): boolean {
  const now = Date.now()
  const recent = (opportunityHits.get(ip) ?? []).filter((stamp) => now - stamp < RATE_WINDOW_MS)
  if (recent.length >= 90) {
    opportunityHits.set(ip, recent)
    return false
  }
  recent.push(now)
  opportunityHits.set(ip, recent)
  return true
}

function allowRequest(ip: string): boolean {
  const now = Date.now()
  const recent = (hits.get(ip) ?? []).filter((stamp) => now - stamp < RATE_WINDOW_MS)
  if (recent.length >= RATE_LIMIT) {
    hits.set(ip, recent)
    return false
  }
  recent.push(now)
  hits.set(ip, recent)
  return true
}

function corsHeaders(origin: string | null, env: Env): HeadersInit {
  const allowed = (env.ALLOWED_ORIGINS || 'https://cmack95953.github.io,http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,capacitor://localhost,https://localhost')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean)
  const allowOrigin = origin && allowed.includes(origin) ? origin : allowed[0]
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET,POST,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Accept, X-App-Passcode, X-Sync-Key',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  }
}

function json(body: unknown, status: number, cors: HeadersInit): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...cors,
      'Content-Type': 'application/json',
    },
  })
}
