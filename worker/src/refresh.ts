import { fetchHeldPrice, heldGradeLabel } from './pipeline'

interface RefreshEnv {
  SLABORRAW_KV?: KVNamespace
  XAI_API_KEY: string
  RESEARCH_MODEL?: string
  MODEL?: string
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
      slabbed?: boolean
      grader?: string | null
      grade?: string | null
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

const DAILY_CAP = 300
const CHUNK = 12

export async function refreshCollectionPrices(env: RefreshEnv): Promise<void> {
  if (!env.SLABORRAW_KV || !env.XAI_API_KEY) return
  const day = new Date().toISOString().slice(0, 10)
  const stateKey = `cron:refresh:${day}`
  const state = ((await env.SLABORRAW_KV.get(stateKey, 'json')) as { processed: number; cursor?: string } | null) ?? {
    processed: 0,
  }
  if (state.processed >= DAILY_CAP) {
    console.log(JSON.stringify({ message: 'refresh_cap_hit', day, cap: DAILY_CAP }))
    return
  }

  const listed = await env.SLABORRAW_KV.list<{ updatedAt: number; deleted: boolean }>({
    prefix: 'h:',
    limit: 100,
    cursor: state.cursor,
  })

  const due: string[] = []
  for (const key of listed.keys) {
    if (key.metadata?.deleted) continue
    due.push(key.name)
    if (due.length >= CHUNK || state.processed + due.length >= DAILY_CAP) break
  }

  let processed = state.processed
  for (let i = 0; i < due.length; i += 3) {
    const batch = due.slice(i, i + 3)
    await Promise.all(batch.map((name) => refreshOne(env, name, day)))
    processed += batch.length
  }

  if (processed >= DAILY_CAP) {
    console.log(JSON.stringify({ message: 'refresh_cap_hit', day, cap: DAILY_CAP, processed }))
  }

  await env.SLABORRAW_KV.put(
    stateKey,
    JSON.stringify({
      processed,
      cursor: listed.list_complete ? undefined : listed.cursor,
    }),
  )
}

export async function refreshStoredCard(env: RefreshEnv, recordKey: string, day = new Date().toISOString().slice(0, 10)): Promise<void> {
  await refreshOne(env, recordKey, day)
}

async function refreshOne(env: RefreshEnv, recordKey: string, day: string): Promise<void> {
  if (!env.SLABORRAW_KV) return
  const raw = await env.SLABORRAW_KV.get(recordKey)
  if (!raw) return
  const payload = JSON.parse(raw) as { card?: StoredCard }
  const card = payload.card
  if (!card?.analysis?.identification || card.example) return
  const already = card.pricePoints?.some((point) => point.day === day)
  if (already && !card.needsPriceRefresh) return

  const id = card.analysis.identification
  const gradeLabel = card.holdingLabel || heldGradeLabel(id)
  const query = [id.year, id.setName, id.playerOrPokemon, id.officialParallel, id.cardNumber, id.printRun]
    .filter(Boolean)
    .join(' ')
  const result = await fetchHeldPrice(
    {
      apiKey: env.XAI_API_KEY,
      researchModel: env.RESEARCH_MODEL || env.MODEL || 'grok-4.20-0309-non-reasoning',
    },
    query,
    gradeLabel || 'Raw',
  )
  if (result.comp.average == null) return

  const points = [...(card.pricePoints ?? []).filter((point) => point.day !== day), { day, value: result.comp.average }].slice(-30)
  const next = {
    ...card,
    heldPrice: result.comp.average,
    priceUpdatedAt: Date.now(),
    pricePoints: points,
    needsPriceRefresh: false,
  }
  await env.SLABORRAW_KV.put(recordKey, JSON.stringify({ card: next }), {
    metadata: { updatedAt: Date.now(), deleted: false },
  })
}
