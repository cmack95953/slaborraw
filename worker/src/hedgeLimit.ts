/**
 * Shared Card Hedge rate limiter for scans and the Deals feed.
 * Caps come from Worker vars so a plan change is a config edit, not a code change.
 * Scans have priority: the feed stops early enough to leave room for scans, and yields
 * while a scan is waiting for capacity.
 * Uses in-memory state + best-effort KV persistence so KV write quotas never break scans.
 */
export interface HedgeLimitEnv {
  SLABORRAW_KV?: { get(key: string): Promise<string | null>; put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void> }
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
let memState: LimitState | null = null
let lastKvWrite = 0

function emptyState(): LimitState {
  return { minute: 0, minuteCount: 0, feedMinuteCount: 0, day: '', dayCount: 0, ocrDayCount: 0, blockedUntil: 0, scanWaitingUntil: 0 }
}

async function readState(env: HedgeLimitEnv): Promise<LimitState> {
  if (memState) return { ...memState }
  const empty = emptyState()
  if (!env.SLABORRAW_KV) return empty
  try {
    const raw = await env.SLABORRAW_KV.get(KEY)
    const parsed = raw ? { ...empty, ...(JSON.parse(raw) as Partial<LimitState>) } : empty
    memState = { ...parsed }
    return parsed
  } catch {
    return empty
  }
}

async function writeState(env: HedgeLimitEnv, state: LimitState, force: boolean) {
  memState = { ...state }
  if (!env.SLABORRAW_KV) return
  const now = Date.now()
  // Persist to KV at most once every 5 minutes (or immediately on 429 backoff) to conserve Free-tier KV writes.
  if (!force && now - lastKvWrite < 5 * 60 * 1000) return
  lastKvWrite = now
  try {
    await env.SLABORRAW_KV.put(KEY, JSON.stringify(state))
  } catch {
    // Best effort: in-memory limiter still protects the API.
  }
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
  private blocked = false

  private env: HedgeLimitEnv
  private state: LimitState
  readonly limits: HedgeLimits
  readonly caller: HedgeCaller

  constructor(env: HedgeLimitEnv, state: LimitState, limits: HedgeLimits, caller: HedgeCaller) {
    this.env = env
    this.state = state
    this.limits = limits
    this.caller = caller
  }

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
    this.blocked = true
  }

  markScanWaiting(ms = 15000) {
    if (this.caller === 'scan') this.state.scanWaitingUntil = Math.max(this.state.scanWaitingUntil, Date.now() + ms)
  }

  async save() {
    await writeState(this.env, this.state, this.blocked)
  }

  snapshot() {
    roll(this.state, Date.now())
    return { ...this.state, limits: this.limits }
  }
}

export async function openHedgeBudget(env: HedgeLimitEnv, caller: HedgeCaller): Promise<HedgeBudget> {
  return new HedgeBudget(env, await readState(env), hedgeLimits(env), caller)
}
