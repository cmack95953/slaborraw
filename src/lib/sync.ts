import { API_URL, PASSCODE_HEADER } from '../config'
import type { QueueCard } from '../types'
import type { HistoryRecord } from './historyDb'

const SYNC_HEADER = 'X-Sync-Key'

export async function pullHistory(passcode: string, syncKey: string): Promise<HistoryRecord[]> {
  const records: HistoryRecord[] = []
  let cursor = ''
  for (let page = 0; page < 20; page += 1) {
    const url = new URL(`${API_URL}/history`)
    url.searchParams.set('limit', '40')
    if (cursor) url.searchParams.set('cursor', cursor)
    const response = await fetch(url, {
      headers: { [PASSCODE_HEADER]: passcode, [SYNC_HEADER]: syncKey },
    })
    if (!response.ok) throw new Error('History sync unavailable')
    const data = (await response.json()) as {
      items?: Array<HistoryRecord & { hasThumb?: boolean }>
      nextCursor?: string | null
    }
    records.push(...(data.items ?? []))
    if (!data.nextCursor) break
    cursor = data.nextCursor
  }
  return records
}

export async function pushHistory(
  passcode: string,
  syncKey: string,
  record: HistoryRecord,
  thumbBase64?: string,
): Promise<void> {
  const response = await fetch(`${API_URL}/history`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      [PASSCODE_HEADER]: passcode,
      [SYNC_HEADER]: syncKey,
    },
    body: JSON.stringify({ ...record, thumbBase64 }),
  })
  if (!response.ok) throw new Error('History upload failed')
}

export async function pullThumb(passcode: string, syncKey: string, id: string): Promise<string | null> {
  const response = await fetch(`${API_URL}/history/thumb/${encodeURIComponent(id)}`, {
    headers: { [PASSCODE_HEADER]: passcode, [SYNC_HEADER]: syncKey },
  })
  if (!response.ok) return null
  const data = (await response.json()) as { thumb?: string }
  return data.thumb ?? null
}

export async function refreshRemotePrice(
  passcode: string,
  syncKey: string,
  id: string,
  signal?: AbortSignal,
): Promise<{ card?: QueueCard; remaining?: number }> {
  const response = await fetch(`${API_URL}/history/refresh`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      [PASSCODE_HEADER]: passcode,
      [SYNC_HEADER]: syncKey,
    },
    body: JSON.stringify({ id }),
    signal,
  })
  const data = (await response.json().catch(() => ({}))) as {
    error?: string
    card?: QueueCard
    remaining?: number
  }
  if (!response.ok) throw new Error(data.error || 'Price refresh failed')
  return data
}

export async function deleteRemoteHistory(passcode: string, syncKey: string, id: string): Promise<void> {
  const response = await fetch(`${API_URL}/history/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { [PASSCODE_HEADER]: passcode, [SYNC_HEADER]: syncKey },
  })
  if (!response.ok) throw new Error('History delete failed')
}

export function mergeHistory(local: HistoryRecord[], remote: HistoryRecord[]): HistoryRecord[] {
  const byId = new Map<string, HistoryRecord>()
  for (const record of [...local, ...remote]) {
    const current = byId.get(record.id)
    if (!current || record.updatedAt >= current.updatedAt) byId.set(record.id, record)
  }
  return [...byId.values()]
}
