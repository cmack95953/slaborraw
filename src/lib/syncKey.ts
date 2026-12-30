const SYNC_KEY_STORAGE = 'slaborraw.syncKey'

export function loadSyncKey(): string | null {
  return localStorage.getItem(SYNC_KEY_STORAGE)
}

export function saveSyncKey(key: string): void {
  localStorage.setItem(SYNC_KEY_STORAGE, key)
}

export function ensureSyncKey(): string {
  const existing = loadSyncKey()
  if (existing && existing.length >= 32) return existing
  const bytes = new Uint8Array(24)
  crypto.getRandomValues(bytes)
  const key = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')
  saveSyncKey(key)
  return key
}
