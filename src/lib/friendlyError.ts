export const AI_CREDITS_MESSAGE = 'Scanning is paused: the AI service SlabOrRaw uses is out of credits. Add credits at console.x.ai.'

export function friendlyScanError(message: string): string {
  if (/spending limit|available credits|insufficient|quota|credits ran out|out of credits|scanning is paused|permission-denied|permission denied/i.test(message)) return AI_CREDITS_MESSAGE
  if (/team\s+[0-9a-f-]{8,}/i.test(message)) return AI_CREDITS_MESSAGE
  if (/failed to fetch|networkerror|load failed/i.test(message)) return 'Could not reach the pricing service. Tap Retry.'
  return message
}
