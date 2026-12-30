import { analyzeRequestSchema } from './schema'
import { analyzeWithGrok } from './xai'

const DEFAULT_MODEL = 'grok-4.7'
const MAX_BODY_BYTES = 10 * 1024 * 1024
const MAX_IMAGE_CHARS = 2_800_000
const RATE_LIMIT = 12
const RATE_WINDOW_MS = 60_000

interface Env {
  XAI_API_KEY: string
  APP_PASSCODE: string
  MODEL?: string
  ALLOWED_ORIGINS?: string
}

const hits = new Map<string, number[]>()

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get('Origin')
    const cors = corsHeaders(origin, env)

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors })
    }

    const url = new URL(request.url)

    if (url.pathname === '/health' && request.method === 'GET') {
      const auth = await authorize(request, env)
      if (!auth.ok) return json({ error: 'Unauthorized' }, 401, cors)
      return json({ ok: true, model: env.MODEL || DEFAULT_MODEL }, 200, cors)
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

      try {
        const analysis = await analyzeWithGrok({
          apiKey: env.XAI_API_KEY,
          model: env.MODEL || DEFAULT_MODEL,
          images,
          textOverride,
          textOnly,
        })
        console.log(JSON.stringify({ message: 'analyze_ok', model: env.MODEL || DEFAULT_MODEL, images: images.length }))
        return json({ analysis }, 200, cors)
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Analysis failed'
        console.error(JSON.stringify({ message: 'analyze_failed', error: message }))
        return json({ error: message }, 502, cors)
      }
    }

    return json({ error: 'Not found' }, 404, cors)
  },
} satisfies ExportedHandler<Env>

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
  const allowed = (env.ALLOWED_ORIGINS || 'https://cmack95953.github.io,http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean)
  const allowOrigin = origin && allowed.includes(origin) ? origin : allowed[0]
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-App-Passcode',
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
