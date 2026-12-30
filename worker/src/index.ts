import { analyzeRequestSchema, cardAnalysisSchema, type CardAnalysis } from './schema'
import { DEFAULT_IDENTIFY_MODEL, DEFAULT_RESEARCH_MODEL } from './models'
import { runPipeline, fetchVariantComps, NeedsBackSignal, NeedsPickSignal, type PipelineEvent } from './pipeline'
import { cardQuery } from './prompt'
import { handleHistory } from './history'
import { refreshStoredCard } from './refresh'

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
}

const hits = new Map<string, number[]>()

export default {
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
          apiVersion: 'set-v5',
        },
        200,
        cors,
      )
    }

    if (url.pathname === '/reprice' && request.method === 'POST') {
      const auth = await authorize(request, env)
      if (!auth.ok) return json({ error: 'Unauthorized' }, 401, cors)
      const ip = request.headers.get('CF-Connecting-IP') || 'unknown'
      if (!allowRequest(ip)) return json({ error: 'Rate limit exceeded. Try again in a minute.' }, 429, cors)
      const body = (await request.json().catch(() => null)) as { identification?: CardAnalysis['identification'] } | null
      if (!body?.identification) return json({ error: 'Missing identification' }, 400, cors)
      if (!env.XAI_API_KEY) return json({ error: 'Worker is missing XAI_API_KEY' }, 500, cors)
      try {
        const comps = await fetchVariantComps(
          {
            apiKey: env.XAI_API_KEY,
            researchModel: env.RESEARCH_MODEL || env.MODEL || DEFAULT_RESEARCH_MODEL,
          },
          cardQuery(body.identification),
        )
        return json({ comps }, 200, cors)
      } catch (error) {
        return json({ error: error instanceof Error ? error.message : 'Reprice failed' }, 502, cors)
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

      const { images, textOverride, textOnly } = parsed.data
      const cacheKey = typeof (raw as { cacheKey?: unknown }).cacheKey === 'string'
        ? `v5:${(raw as { cacheKey: string }).cacheKey.slice(0, 120)}`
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
          const message = error instanceof Error ? error.message : 'Analysis failed'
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
          const message = error instanceof Error ? error.message : 'Analysis failed'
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
