interface HistoryEnv {
  SLABORRAW_KV?: KVNamespace
}

interface HistoryMeta {
  updatedAt: number
  deleted: boolean
}

interface HistoryBody {
  id?: string
  updatedAt?: number
  deleted?: boolean
  card?: unknown
  thumbBase64?: string
}

const MAX_THUMB_CHARS = 80_000

export async function handleHistory(
  request: Request,
  env: HistoryEnv,
  url: URL,
  cors: HeadersInit,
): Promise<Response | null> {
  if (!url.pathname.startsWith('/history')) return null
  if (!env.SLABORRAW_KV) return json({ error: 'History storage is not configured' }, 503, cors)

  const syncKey = request.headers.get('X-Sync-Key') || ''
  if (syncKey.length < 32) return json({ error: 'Missing sync key' }, 401, cors)
  const keyHash = await sha256(syncKey)

  if (url.pathname === '/history' && request.method === 'GET') {
    const limit = Math.min(50, Math.max(1, Number(url.searchParams.get('limit') || '40')))
    const cursor = url.searchParams.get('cursor') || undefined
    const listed = await env.SLABORRAW_KV.list<HistoryMeta>({
      prefix: `h:${keyHash}:`,
      limit,
      cursor,
    })
    const items = []
    for (const key of listed.keys) {
      const raw = await env.SLABORRAW_KV.get(key.name)
      if (!raw) continue
      const payload = JSON.parse(raw) as { card?: unknown }
      items.push({
        id: key.name.slice(`h:${keyHash}:`.length),
        updatedAt: key.metadata?.updatedAt ?? 0,
        deleted: Boolean(key.metadata?.deleted),
        card: payload.card ?? {},
      })
    }
    return json({ items, nextCursor: listed.list_complete ? null : listed.cursor }, 200, cors)
  }

  if (url.pathname === '/history' && request.method === 'POST') {
    const body = (await request.json()) as HistoryBody
    if (!body.id || !body.updatedAt || !body.card) return json({ error: 'Invalid history item' }, 400, cors)

    const recordKey = `h:${keyHash}:${body.id}`
    const existing = await env.SLABORRAW_KV.getWithMetadata<HistoryMeta>(recordKey)
    if ((existing.metadata?.updatedAt ?? 0) > body.updatedAt) {
      return json({ ok: true, skipped: true }, 200, cors)
    }

    const card = body.card as { images?: string[] }
    const value = JSON.stringify({ card: { ...card, images: [] } })
    const unchanged =
      existing.value === value &&
      existing.metadata?.updatedAt === body.updatedAt &&
      Boolean(existing.metadata?.deleted) === Boolean(body.deleted)
    if (!unchanged) {
      await env.SLABORRAW_KV.put(recordKey, value, {
        metadata: { updatedAt: body.updatedAt, deleted: Boolean(body.deleted) },
      })
    }

    if (body.thumbBase64 && body.thumbBase64.length <= MAX_THUMB_CHARS) {
      const thumbKey = `t:${keyHash}:${body.id}`
      const thumbValue = `data:image/jpeg;base64,${body.thumbBase64}`
      const currentThumb = await env.SLABORRAW_KV.get(thumbKey)
      if (currentThumb !== thumbValue) await env.SLABORRAW_KV.put(thumbKey, thumbValue)
    }
    return json({ ok: true, skipped: unchanged }, 200, cors)
  }

  const thumbMatch = url.pathname.match(/^\/history\/thumb\/([^/]+)$/)
  if (thumbMatch && request.method === 'GET') {
    const id = decodeURIComponent(thumbMatch[1])
    const thumb = await env.SLABORRAW_KV.get(`t:${keyHash}:${id}`)
    if (!thumb) return json({ error: 'Not found' }, 404, cors)
    return json({ thumb }, 200, cors)
  }

  const deleteMatch = url.pathname.match(/^\/history\/([^/]+)$/)
  if (deleteMatch && request.method === 'DELETE') {
    const id = decodeURIComponent(deleteMatch[1])
    const recordKey = `h:${keyHash}:${id}`
    const existing = await env.SLABORRAW_KV.getWithMetadata<HistoryMeta>(recordKey)
    if (existing.metadata?.deleted) return json({ ok: true, skipped: true }, 200, cors)
    const updatedAt = Date.now()
    await env.SLABORRAW_KV.put(recordKey, existing.value || JSON.stringify({ card: {} }), {
      metadata: { updatedAt, deleted: true },
    })
    return json({ ok: true }, 200, cors)
  }

  return json({ error: 'Not found' }, 404, cors)
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

function json(body: unknown, status: number, cors: HeadersInit): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  })
}
