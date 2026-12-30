/**
 * Single place to point the frontend at the Cloudflare Worker.
 * Override at build time with VITE_API_URL, or edit DEFAULT_API_URL.
 *
 * After `npx wrangler deploy` in /worker, the URL looks like:
 *   https://slaborraw-api.<your-subdomain>.workers.dev
 */
export const DEFAULT_API_URL = 'https://slaborraw-api.ripz-prototypes.workers.dev'

export const API_URL = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') || DEFAULT_API_URL

export const PAGES_ORIGIN = 'https://cmack95953.github.io'

export const PASSCODE_HEADER = 'X-App-Passcode'

export const PASSCODE_STORAGE_KEY = 'slaborraw.passcode'
export const PASSCODE_TTL_MS = 30 * 24 * 60 * 60 * 1000

export const SETTINGS_STORAGE_KEY = 'slaborraw.settings'
export const QUEUE_STORAGE_KEY = 'slaborraw.queue'

export const MAX_IMAGE_EDGE = 1600
export const JPEG_QUALITY = 0.82
export const ANALYZE_CONCURRENCY = 3
export const REFRESH_CONCURRENCY = 3
export const REFRESH_COST_PER_CARD = 0.015
export const REFRESH_CONFIRM_AFTER = 25
