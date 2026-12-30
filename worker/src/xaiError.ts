export const AI_CREDITS_MESSAGE = 'Scanning is paused: the AI service SlabOrRaw uses is out of credits. Add credits at console.x.ai.'

export function friendlyXaiError(status: number, raw: string): string {
  const text = raw.toLowerCase()
  if (
    status === 402
    || status === 429
    || text.includes('spending limit')
    || text.includes('available credits')
    || text.includes('insufficient')
    || text.includes('quota')
    || text.includes('permission-denied')
    || text.includes('permission denied')
    || (status === 403 && (text.includes('credit') || text.includes('spending') || text.includes('permission')))
  ) {
    return AI_CREDITS_MESSAGE
  }
  if (status === 401 || status === 403) return 'AI request was rejected. Check the Worker API key, then tap Retry.'
  if (looksLikeRawProviderError(raw) || /https?:\/\/|api\.x\.ai|api\.grok\.com/i.test(raw)) {
    return 'AI lookup failed. Tap Retry.'
  }
  return raw.trim() || 'AI lookup failed. Tap Retry.'
}

export function looksLikeRawProviderError(message: string): boolean {
  return /team\s+[0-9a-f-]{8,}|spending limit|available credits|xai request failed/i.test(message)
}
