import type { QueueCard } from '../types'

const DB_NAME = 'slaborraw'
const DB_VERSION = 1

export interface StoredCard extends Omit<QueueCard, 'images'> {
  imageIds: string[]
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains('cards')) db.createObjectStore('cards', { keyPath: 'id' })
      if (!db.objectStoreNames.contains('images')) db.createObjectStore('images')
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('IndexedDB failed'))
  })
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'))
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'))
  })
}

export async function saveImage(id: string, blob: Blob): Promise<void> {
  const db = await openDb()
  const tx = db.transaction('images', 'readwrite')
  tx.objectStore('images').put(blob, id)
  await txDone(tx)
  db.close()
}

export async function loadImage(id: string): Promise<Blob | null> {
  const db = await openDb()
  const tx = db.transaction('images', 'readonly')
  const blob = await requestToPromise<Blob | undefined>(tx.objectStore('images').get(id))
  db.close()
  return blob ?? null
}

export async function saveCards(cards: StoredCard[]): Promise<void> {
  const db = await openDb()
  const tx = db.transaction('cards', 'readwrite')
  const store = tx.objectStore('cards')
  store.clear()
  for (const card of cards) store.put(card)
  await txDone(tx)
  db.close()
}

export async function loadCards(): Promise<StoredCard[]> {
  const db = await openDb()
  const tx = db.transaction('cards', 'readonly')
  const cards = await requestToPromise<StoredCard[]>(tx.objectStore('cards').getAll())
  db.close()
  return cards ?? []
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'))
  })
}
