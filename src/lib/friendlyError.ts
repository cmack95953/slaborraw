export const AI_CREDITS_MESSAGE = 'AI credits ran out. Top up in the xAI console, then tap Retry.'

export function friendlyScanError(message: string): string {
  if (/spending limit|available credits|insufficient|quota|credits ran out/i.test(message)) return AI_CREDITS_MESSAGE
  if (/team\s+[0-9a-f-]{8,}/i.test(message)) return AI_CREDITS_MESSAGE
  if (/failed to fetch|networkerror|load failed/i.test(message)) return 'Could not reach the pricing service. Tap Retry.'
  return message
}
