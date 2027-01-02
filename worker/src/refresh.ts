import { fetchHeldPrice, heldGradeLabel } from './pipeline'

interface RefreshEnv {
  SLABORRAW_KV?: KVNamespace
  XAI_API_KEY?: string
  RESEARCH_MODEL?: string
  MODEL?: string
  EBAY_CLIENT_ID?: string
  EBAY_CLIENT_SECRET?: string
  EBAY_ENV?: string
  CARDHEDGER_API_KEY?: string
}

interface StoredCard {
  analysis?: {
    identification?: {
      year?: string
      setName?: string
      cardNumber?: string
      playerOrPokemon?: string
      officialParallel?: string | null
      printRun?: string | null
      isAuto?: boolean
      isRelic?: boolean
      relicType?: string | null
      slabbed?: boolean
      grader?: string | null
      grade?: string | null
      hedgeCardId?: string | null
    }
    comps?: Record<string, unknown>
  }
  holdingKind?: string
  holdingLabel?: string
  heldPrice?: number | null
  priceUpdatedAt?: number | null
  pricePoints?: Array<{ day: string; value: number }>
  needsPriceRefresh?: boolean
  example?: boolean
}

export const DAILY_REFRESH_CAP = 300

export type RefreshResult =
  | { ok: true; card: StoredCard; remaining: number }
  | { ok: false; status: number; error: string; remaining: number }

export async function refreshStoredCard(env: RefreshEnv, keyHash: string, recordKey: string): Promise<RefreshResult> {
  if (!env.SLABORRAW_KV) return { ok: false, status: 503, error: 'History storage is not configured', remaining: 0 }
  const day = new Date().toISOString().slice(0, 10)
  const remainingBefore = await remainingRefreshes(env.SLABORRAW_KV, keyHash, day)
  if (remainingBefore <= 0) {
    return { ok: false, status: 429, error: 'Daily refresh cap reached', remaining: 0 }
  }

  const raw = await env.SLABORRAW_KV.get(recordKey)
  if (!raw) return { ok: false, status: 404, error: 'Card is not in cloud backup yet', remaining: remainingBefore }
  const payload = JSON.parse(raw) as { card?: StoredCard }
  const card = payload.card
  if (!card?.analysis?.identification || card.example) {
    return { ok: false, status: 400, error: 'Card cannot be refreshed', remaining: remainingBefore }
  }

  const id = card.analysis.identification
  const gradeLabel = card.holdingLabel || heldGradeLabel(id)
  const result = await fetchHeldPrice(env, {
    year: id.year,
    setName: id.setName,
    playerOrPokemon: id.playerOrPokemon,
    officialParallel: id.officialParallel,
    printRun: id.printRun,
    cardNumber: id.cardNumber,
    isAuto: id.isAuto,
    isRelic: id.isRelic,
    relicType: id.relicType,
    hedgeCardId: id.hedgeCardId,
  }, gradeLabel || 'Raw')
  if (result.comp.average == null) {
    return { ok: false, status: 502, error: 'Held-grade price unavailable', remaining: remainingBefore }
  }

  const remaining = await consumeRefresh(env.SLABORRAW_KV, keyHash, day)
  const points = [...(card.pricePoints ?? []), { day, value: result.comp.average }].slice(-30)
  const next: StoredCard = {
    ...card,
    heldPrice: result.comp.average,
    priceUpdatedAt: Date.now(),
    pricePoints: points,
    needsPriceRefresh: false,
  }
  await env.SLABORRAW_KV.put(recordKey, JSON.stringify({ card: next }), {
    metadata: { updatedAt: Date.now(), deleted: false },
  })
  return { ok: true, card: next, remaining }
}

async function remainingRefreshes(kv: KVNamespace, keyHash: string, day: string): Promise<number> {
  const used = Number((await kv.get(capKey(keyHash, day))) || '0')
  return Math.max(0, DAILY_REFRESH_CAP - (Number.isFinite(used) ? used : 0))
}

async function consumeRefresh(kv: KVNamespace, keyHash: string, day: string): Promise<number> {
  const key = capKey(keyHash, day)
  const used = Number((await kv.get(key)) || '0')
  const next = (Number.isFinite(used) ? used : 0) + 1
  await kv.put(key, String(next), { expirationTtl: 60 * 60 * 48 })
  return Math.max(0, DAILY_REFRESH_CAP - next)
}

function capKey(keyHash: string, day: string): string {
  return `refreshcap:${keyHash}:${day}`
}
