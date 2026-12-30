export function relativeTime(timestamp: number | null | undefined, now = Date.now()): string {
  if (!timestamp) return 'never'
  const delta = Math.max(0, now - timestamp)
  const minutes = Math.floor(delta / 60_000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  if (days < 14) return `${days}d ago`
  return new Date(timestamp).toLocaleDateString()
}

export function updatedLabel(timestamp: number | null | undefined, now = Date.now()): string {
  return `Updated ${relativeTime(timestamp, now)}`
}
