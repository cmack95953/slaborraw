import { applicationToken, ebayBrowseHost, type EbayBrowseEnv } from './ebayBrowse'
import { parseListingCard, type OpportunitySport } from './opportunityParse'

/**
 * Slab cert numbers from eBay item specifics ("Certification Number"), cached in KV per listing.
 * A cert never changes, so each listing is looked up once. PSA cert details are filled in only
 * when PSA_API_TOKEN is configured; nothing is estimated.
 */
export interface SlabCertEnv extends EbayBrowseEnv {
  SLABORRAW_KV?: { get(key: string): Promise<string | null>; put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void> }
  PSA_API_TOKEN?: string
}

export interface SlabCertRecord {
  cert: string | null
  grader: string | null
  checkedAt: number
  psa?: { year: string; brand: string; setName: string; cardNumber: string; variety: string; grade: string; subject: string } | null
}

interface CertBlob {
  items: Record<string, SlabCertRecord>
}

interface ListingsBlob {
  players: Record<string, { at: number; listings: Array<{ id: string; title: string; format: string; endsAt: string | null }> }>
}

const SPORTS: OpportunitySport[] = ['NFL', 'NBA', 'MLB', 'Pokemon']
const MAX_ITEM_LOOKUPS = 5
const MAX_PSA_LOOKUPS = 5

async function readBlob<T>(env: SlabCertEnv, key: string, fallback: T): Promise<T> {
  if (!env.SLABORRAW_KV) return fallback
  try {
    const raw = await env.SLABORRAW_KV.get(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

function graderFromAspect(value: string | undefined, title: string): string | null {
  const hay = `${value ?? ''} ${title}`.toUpperCase()
  for (const g of ['PSA', 'BGS', 'SGC', 'CGC', 'TAG']) if (new RegExp(`\\b${g}\\b`).test(hay)) return g
  return null
}

export async function fetchItemCert(env: SlabCertEnv, token: string, legacyId: string, title: string): Promise<SlabCertRecord | null> {
  try {
    const response = await fetch(`${ebayBrowseHost(env)}/buy/browse/v1/item/get_item_by_legacy_id?legacy_item_id=${encodeURIComponent(legacyId)}`, {
      headers: { Authorization: `Bearer ${token}`, 'X-EBAY-C-MARKETPLACE-ID': 'EBAY_US' },
    })
    if (response.status === 404) return { cert: null, grader: null, checkedAt: Date.now() }
    if (!response.ok) return null
    const data = (await response.json()) as { localizedAspects?: Array<{ name?: string; value?: string }> }
    const aspects = data.localizedAspects ?? []
    const certAspect = aspects.find((a) => /certification number|cert number|certification #/i.test(a.name ?? ''))
    const graderAspect = aspects.find((a) => /professional grader/i.test(a.name ?? ''))
    const cert = certAspect?.value?.replace(/[^0-9A-Za-z-]/g, '') || null
    return { cert, grader: graderFromAspect(graderAspect?.value, title), checkedAt: Date.now() }
  } catch {
    return null
  }
}

async function fetchPsaCert(token: string, cert: string): Promise<SlabCertRecord['psa'] | undefined> {
  try {
    const response = await fetch(`https://api.psacard.com/publicapi/cert/GetByCertNumber/${encodeURIComponent(cert)}`, {
      headers: { Authorization: `bearer ${token}` },
    })
    if (response.status === 404) return null
    if (!response.ok) return undefined
    const data = (await response.json()) as { PSACert?: Record<string, string | number | null> }
    const c = data.PSACert
    if (!c) return null
    return {
      year: String(c.YearIssued ?? c.Year ?? ''),
      brand: String(c.Brand ?? ''),
      setName: String(c.Brand ?? ''),
      cardNumber: String(c.CardNumber ?? ''),
      variety: String(c.Variety ?? ''),
      grade: String(c.CardGrade ?? c.GradeDescription ?? ''),
      subject: String(c.Subject ?? ''),
    }
  } catch {
    return undefined
  }
}

export async function harvestSlabCerts(env: SlabCertEnv, sportHint?: OpportunitySport): Promise<{ lookedUp: number; withCert: number; psaLookedUp: number; psaConfigured: boolean; cached: number }> {
  const sport = sportHint ?? SPORTS[Math.floor(Date.now() / (5 * 60 * 1000)) % SPORTS.length]!
  const listings = await readBlob<ListingsBlob>(env, `deals-feed:listings:v1:${sport}`, { players: {} })
  const blob = await readBlob<CertBlob>(env, `deals-certs:v1:${sport}`, { items: {} })
  let dirty = false
  let lookedUp = 0
  let withCert = 0

  const candidates: Array<{ id: string; title: string; rank: number }> = []
  for (const [player, entry] of Object.entries(listings.players)) {
    for (const listing of entry.listings) {
      if (blob.items[listing.id]) continue
      const card = parseListingCard(listing.title, player, sport)
      if (!card || !card.grade.slabbed) continue
      const end = listing.endsAt ? Date.parse(listing.endsAt) : Number.NaN
      candidates.push({ id: listing.id, title: listing.title, rank: listing.format === 'auction' && Number.isFinite(end) ? end : Number.POSITIVE_INFINITY })
    }
  }
  candidates.sort((a, b) => a.rank - b.rank)

  if (candidates.length) {
    const token = await applicationToken(env)
    if (token) {
      for (const candidate of candidates.slice(0, MAX_ITEM_LOOKUPS)) {
        const record = await fetchItemCert(env, token, candidate.id, candidate.title)
        lookedUp += 1
        if (!record) continue
        blob.items[candidate.id] = record
        dirty = true
        if (record.cert) withCert += 1
      }
    }
  }

  let psaLookedUp = 0
  if (env.PSA_API_TOKEN) {
    for (const record of Object.values(blob.items)) {
      if (psaLookedUp >= MAX_PSA_LOOKUPS) break
      if (!record.cert || record.grader !== 'PSA' || record.psa !== undefined) continue
      const psa = await fetchPsaCert(env.PSA_API_TOKEN, record.cert)
      psaLookedUp += 1
      if (psa !== undefined) {
        record.psa = psa
        dirty = true
      }
    }
  }

  if (dirty && env.SLABORRAW_KV) await env.SLABORRAW_KV.put(`deals-certs:v1:${sport}`, JSON.stringify(blob))
  return { lookedUp, withCert, psaLookedUp, psaConfigured: Boolean(env.PSA_API_TOKEN), cached: Object.keys(blob.items).length }
}

export async function slabCertStats(env: SlabCertEnv) {
  const out: Record<string, { checked: number; withCert: number; psa: number }> = {}
  for (const sport of SPORTS) {
    const blob = await readBlob<CertBlob>(env, `deals-certs:v1:${sport}`, { items: {} })
    const records = Object.values(blob.items)
    out[sport] = { checked: records.length, withCert: records.filter((r) => r.cert).length, psa: records.filter((r) => r.psa).length }
  }
  return out
}
