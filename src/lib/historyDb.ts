import type { QueueCard } from '../types'

const DB_NAME = 'slaborraw-history'
const DB_VERSION = 1

export interface HistoryRecord {
  id: string
  updatedAt: number
  deleted: boolean
  card: QueueCard
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains('items')) db.createObjectStore('items', { keyPath: 'id' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('History IndexedDB failed'))
  })
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? new Error('History write failed'))
  })
}

export async function loadHistory(): Promise<HistoryRecord[]> {
  const db = await openDb()
  const tx = db.transaction('items', 'readonly')
  const rows = await new Promise<HistoryRecord[]>((resolve, reject) => {
    const request = tx.objectStore('items').getAll()
    request.onsuccess = () => resolve((request.result as HistoryRecord[]) ?? [])
    request.onerror = () => reject(request.error)
  })
  db.close()
  return rows
}

export async function putHistory(record: HistoryRecord): Promise<void> {
  const db = await openDb()
  const tx = db.transaction('items', 'readwrite')
  tx.objectStore('items').put(record)
  await done(tx)
  db.close()
}

export async function putHistoryMany(records: HistoryRecord[]): Promise<void> {
  const db = await openDb()
  const tx = db.transaction('items', 'readwrite')
  for (const record of records) tx.objectStore('items').put(record)
  await done(tx)
  db.close()
}
