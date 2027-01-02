/**
 * Shared Card Hedge rate limiter for scans and the Deals feed.
 * Caps come from Worker vars so a plan change is a config edit, not a code change.
 * Scans have priority: the feed stops early enough to leave room for scans, and yields
 * while a scan is waiting for capacity.
 */
export interface HedgeLimitEnv {
  SLABORRAW_KV?: KVNamespace
  CARDHEDGE_PER_MINUTE?: string
  CARDHEDGE_PER_DAY?: string
  CARDHEDGE_OCR_PER_DAY?: string
  CARDHEDGE_FEED_PER_MINUTE?: string
  CARDHEDGE_SCAN_RESERVE_PER_MINUTE?: string
}

export interface HedgeLimits {
  perMinute: number
  perDay: number
  ocrPerDay: number
  feedPerMinute: number
  scanReservePerMinute: number
}

function num(value: string | undefined, fallback: number): number {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback
}

export function hedgeLimits(env: HedgeLimitEnv): HedgeLimits {
  const perMinute = num(env.CARDHEDGE_PER_MINUTE, 300)
  const scanReservePerMinute = Math.min(perMinute - 1, num(env.CARDHEDGE_SCAN_RESERVE_PER_MINUTE, 40))
  const feedDefault = Math.max(1, perMinute - scanReservePerMinute)
  return {
    perMinute,
    perDay: num(env.CARDHEDGE_PER_DAY, 150000),
    ocrPerDay: num(env.CARDHEDGE_OCR_PER_DAY, 2000),
    feedPerMinute: Math.min(perMinute, num(env.CARDHEDGE_FEED_PER_MINUTE, feedDefault)),
    scanReservePerMinute,
  }
}

interface LimitState {
  minute: number
  minuteCount: number
  feedMinuteCount: number
  day: string
  dayCount: number
  ocrDayCount: number
  blockedUntil: number
  scanWaitingUntil: number
}

const KEY = 'cardhedge:limit:v1'

async function readState(env: HedgeLimitEnv): Promise<LimitState> {
  const empty: LimitState = { minute: 0, minuteCount: 0, feedMinuteCount: 0, day: '', dayCount: 0, ocrDayCount: 0, blockedUntil: 0, scanWaitingUntil: 0 }
  if (!env.SLABORRAW_KV) return empty
  try {
    const raw = await env.SLABORRAW_KV.get(KEY)
    return raw ? { ...empty, ...(JSON.parse(raw) as Partial<LimitState>) } : empty
  } catch {
    return empty
  }
}

async function writeState(env: HedgeLimitEnv, state: LimitState) {
  if (!env.SLABORRAW_KV) return
  await env.SLABORRAW_KV.put(KEY, JSON.stringify(state))
}

function roll(state: LimitState, now: number) {
  const minute = Math.floor(now / 60000)
  const day = new Date(now).toISOString().slice(0, 10)
  if (state.minute !== minute) {
    state.minute = minute
    state.minuteCount = 0
    state.feedMinuteCount = 0
  }
  if (state.day !== day) {
    state.day = day
    state.dayCount = 0
    state.ocrDayCount = 0
  }
}

export type HedgeCaller = 'scan' | 'feed'

export class HedgeBudget {
  constructor(private env: HedgeLimitEnv, private state: LimitState, readonly limits: HedgeLimits, readonly caller: HedgeCaller) {}

  /** Reserve one request if the shared caps allow it. */
  take(ocr = false): boolean {
    const now = Date.now()
    roll(this.state, now)
    if (now < this.state.blockedUntil) return false
    if (this.state.minuteCount >= this.limits.perMinute) return false
    if (this.state.dayCount >= this.limits.perDay) return false
    if (ocr && this.state.ocrDayCount >= this.limits.ocrPerDay) return false
    if (this.caller === 'feed') {
      if (now < this.state.scanWaitingUntil) return false
      if (this.state.feedMinuteCount >= this.limits.feedPerMinute) return false
      // Keep the reserve free for scans.
      if (this.state.minuteCount >= this.limits.perMinute - this.limits.scanReservePerMinute) return false
      this.state.feedMinuteCount += 1
    }
    this.state.minuteCount += 1
    this.state.dayCount += 1
    if (ocr) this.state.ocrDayCount += 1
    return true
  }

  block(retryAfterSeconds: number | null) {
    const wait = retryAfterSeconds && retryAfterSeconds > 0 ? retryAfterSeconds : 60
    this.state.blockedUntil = Math.max(this.state.blockedUntil, Date.now() + wait * 1000)
  }

  markScanWaiting(ms = 15000) {
    if (this.caller === 'scan') this.state.scanWaitingUntil = Math.max(this.state.scanWaitingUntil, Date.now() + ms)
  }

  async save() {
    await writeState(this.env, this.state)
  }

  snapshot() {
    roll(this.state, Date.now())
    return { ...this.state, limits: this.limits }
  }
}

export async function openHedgeBudget(env: HedgeLimitEnv, caller: HedgeCaller): Promise<HedgeBudget> {
  return new HedgeBudget(env, await readState(env), hedgeLimits(env), caller)
}
