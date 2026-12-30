interface HistoryEnv {
  HISTORY_DB?: D1Database
  THUMBS?: R2Bucket
}

interface HistoryBody {
  id?: string
  updatedAt?: number
  deleted?: boolean
  card?: unknown
  thumbBase64?: string
}

export async function handleHistory(
  request: Request,
  env: HistoryEnv,
  url: URL,
  cors: HeadersInit,
): Promise<Response | null> {
  if (!url.pathname.startsWith('/history')) return null
  if (!env.HISTORY_DB) return json({ error: 'History storage is not configured' }, 503, cors)

  const syncKey = request.headers.get('X-Sync-Key') || ''
  if (syncKey.length < 32) return json({ error: 'Missing sync key' }, 401, cors)
  const keyHash = await sha256(syncKey)
  await env.HISTORY_DB.prepare('INSERT OR IGNORE INTO sync_keys (key_hash, created_at) VALUES (?, ?)')
    .bind(keyHash, Date.now())
    .run()

  if (url.pathname === '/history' && request.method === 'GET') {
    const limit = Math.min(50, Math.max(1, Number(url.searchParams.get('limit') || '40')))
    const cursor = Number(url.searchParams.get('cursor') || '0')
    const rows = await env.HISTORY_DB.prepare(
      `SELECT id, updated_at, deleted, payload, thumb_key
       FROM history
       WHERE key_hash = ? AND (? = 0 OR updated_at < ?)
       ORDER BY updated_at DESC
       LIMIT ?`,
    )
      .bind(keyHash, cursor, cursor, limit + 1)
      .all<{ id: string; updated_at: number; deleted: number; payload: string; thumb_key: string | null }>()

    const page = rows.results.slice(0, limit)
    const items = page.map((row) => ({
      id: row.id,
      updatedAt: row.updated_at,
      deleted: row.deleted === 1,
      card: JSON.parse(row.payload) as unknown,
      hasThumb: Boolean(row.thumb_key),
    }))
    const nextCursor = rows.results.length > limit ? String(page[page.length - 1]?.updated_at ?? '') : null
    return json({ items, nextCursor }, 200, cors)
  }

  if (url.pathname === '/history' && request.method === 'POST') {
    const body = (await request.json()) as HistoryBody
    if (!body.id || !body.updatedAt || !body.card) return json({ error: 'Invalid history item' }, 400, cors)

    const existing = await env.HISTORY_DB.prepare('SELECT updated_at FROM history WHERE key_hash = ? AND id = ?')
      .bind(keyHash, body.id)
      .first<{ updated_at: number }>()
    if (existing && existing.updated_at > body.updatedAt) {
      return json({ ok: true, skipped: true }, 200, cors)
    }

    let thumbKey: string | null = null
    if (body.thumbBase64 && env.THUMBS) {
      thumbKey = `${keyHash}/${body.id}.jpg`
      await env.THUMBS.put(thumbKey, base64ToBytes(body.thumbBase64), {
        httpMetadata: { contentType: 'image/jpeg' },
      })
    }

    const card = body.card as { images?: string[] }
    const payload = JSON.stringify({ ...card, images: [] })
    await env.HISTORY_DB.prepare(
      `INSERT INTO history (key_hash, id, updated_at, deleted, payload, thumb_key)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(key_hash, id) DO UPDATE SET
         updated_at = excluded.updated_at,
         deleted = excluded.deleted,
         payload = excluded.payload,
         thumb_key = COALESCE(excluded.thumb_key, history.thumb_key)`,
    )
      .bind(keyHash, body.id, body.updatedAt, body.deleted ? 1 : 0, payload, thumbKey)
      .run()
    return json({ ok: true }, 200, cors)
  }

  const thumbMatch = url.pathname.match(/^\/history\/thumb\/([^/]+)$/)
  if (thumbMatch && request.method === 'GET') {
    if (!env.THUMBS) return json({ error: 'Thumbnail storage is not configured' }, 503, cors)
    const id = decodeURIComponent(thumbMatch[1])
    const row = await env.HISTORY_DB.prepare('SELECT thumb_key FROM history WHERE key_hash = ? AND id = ? AND deleted = 0')
      .bind(keyHash, id)
      .first<{ thumb_key: string | null }>()
    if (!row?.thumb_key) return json({ error: 'Not found' }, 404, cors)
    const object = await env.THUMBS.get(row.thumb_key)
    if (!object) return json({ error: 'Not found' }, 404, cors)
    return new Response(object.body, {
      headers: { ...cors, 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=3600' },
    })
  }

  const deleteMatch = url.pathname.match(/^\/history\/([^/]+)$/)
  if (deleteMatch && request.method === 'DELETE') {
    const id = decodeURIComponent(deleteMatch[1])
    await env.HISTORY_DB.prepare(
      `INSERT INTO history (key_hash, id, updated_at, deleted, payload, thumb_key)
       VALUES (?, ?, ?, 1, '{}', NULL)
       ON CONFLICT(key_hash, id) DO UPDATE SET deleted = 1, updated_at = excluded.updated_at`,
    )
      .bind(keyHash, id, Date.now())
      .run()
    return json({ ok: true }, 200, cors)
  }

  return json({ error: 'Not found' }, 404, cors)
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return bytes
}

function json(body: unknown, status: number, cors: HeadersInit): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  })
}
