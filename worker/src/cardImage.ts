import { saleRejectReason, type SoldCard } from './soldComps'
export interface CardImageQuery {
  year?: string
  set?: string
  player?: string
  number?: string
  variant?: string
  sport?: string
}

export interface CardImageResult {
  imageUrl: string | null
  source: 'ebay' | 'pokemon' | 'bing' | null
}

export function cardImageKey(query: CardImageQuery): string {
  return [query.year, query.set, query.player, query.number, query.variant, query.sport]
    .map((part) => (part ?? '').trim().toLowerCase())
    .join('|')
}

export function cardImageTitle(query: CardImageQuery): string {
  return [query.year, query.set, query.player, query.number ? `#${query.number.replace(/^#/, '')}` : '', query.variant]
    .map((part) => (part ?? '').trim())
    .filter(Boolean)
    .join(' ')
}

export function pickEbayImage(
  items: Array<{ title?: string; image?: { imageUrl?: string }; thumbnailImages?: Array<{ imageUrl?: string }> }>,
  query: CardImageQuery,
): string | null {
  const player = (query.player ?? '').toLowerCase()
  const number = (query.number ?? '').replace(/^#/, '').toLowerCase()
  const ranked = items
    .map((item) => {
      const title = (item.title ?? '').toLowerCase()
      let score = 0
      if (player && title.includes(player)) score += 4
      if (number && title.includes(number)) score += 4
      if (query.year && title.includes(query.year)) score += 2
      if (query.set && query.set.toLowerCase().split(/\s+/).some((word) => word.length > 2 && title.includes(word))) score += 1
      const imageUrl = item.image?.imageUrl || item.thumbnailImages?.[0]?.imageUrl || ''
      return { score, imageUrl }
    })
    .filter((item) => item.imageUrl && item.score >= 4)
    .sort((a, b) => b.score - a.score)
  return ranked[0]?.imageUrl ?? null
}

async function ebayAppToken(clientId: string, clientSecret: string): Promise<string | null> {
  const basic = btoa(`${clientId}:${clientSecret}`)
  const response = await fetch('https://api.ebay.com/identity/v1/oauth2/token', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basic}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials&scope=' + encodeURIComponent('https://api.ebay.com/oauth/api_scope'),
  })
  if (!response.ok) return null
  const data = (await response.json()) as { access_token?: string }
  return data.access_token ?? null
}

async function ebayImage(query: CardImageQuery, clientId?: string, clientSecret?: string): Promise<string | null> {
  if (!clientId || !clientSecret) return null
  const token = await ebayAppToken(clientId, clientSecret)
  if (!token) return null
  const params = new URLSearchParams({
    q: cardImageTitle(query),
    limit: '8',
  })
  const response = await fetch(`https://api.ebay.com/buy/browse/v1/item_summary/search?${params.toString()}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      'X-EBAY-C-MARKETPLACE-ID': 'EBAY_US',
    },
  })
  if (!response.ok) return null
  const data = (await response.json()) as { itemSummaries?: Array<{ title?: string; image?: { imageUrl?: string }; thumbnailImages?: Array<{ imageUrl?: string }> }> }
  return pickEbayImage(data.itemSummaries ?? [], query)
}

async function pokemonImage(query: CardImageQuery): Promise<string | null> {
  const sport = (query.sport ?? '').toLowerCase()
  const set = (query.set ?? '').toLowerCase()
  if (sport !== 'pokemon' && !set.includes('pokemon') && !/obsidian|evolutions|151|prismatic/i.test(set)) return null
  const name = (query.player ?? '').replace(/\s+ex$/i, '').trim()
  const number = (query.number ?? '').split('/')[0]?.replace(/^#/, '').trim()
  if (!name) return null
  const q = [`name:"${name}"`, number ? `number:${number}` : ''].filter(Boolean).join(' ')
  const response = await fetch(`https://api.pokemontcg.io/v2/cards?q=${encodeURIComponent(q)}&pageSize=3`)
  if (!response.ok) return null
  const data = (await response.json()) as { data?: Array<{ images?: { large?: string; small?: string } }> }
  return data.data?.[0]?.images?.large || data.data?.[0]?.images?.small || null
}

export async function lookupCardImage(
  query: CardImageQuery,
  env: { SLABORRAW_KV?: KVNamespace; EBAY_CLIENT_ID?: string; EBAY_CLIENT_SECRET?: string },
): Promise<CardImageResult> {
  const key = `cardimg:v2:${cardImageKey(query)}`
  const cached = env.SLABORRAW_KV ? await env.SLABORRAW_KV.get(key) : null
  if (cached) {
    try {
      const parsed = JSON.parse(cached) as CardImageResult
      if (parsed.imageUrl) return parsed
    } catch {
      // Ignore a bad cache entry and look the image up again.
    }
  }
  try {
    const ebay = await ebayImage(query, env.EBAY_CLIENT_ID, env.EBAY_CLIENT_SECRET)
    if (ebay) {
      const found = { imageUrl: ebay, source: 'ebay' as const }
      if (env.SLABORRAW_KV) await env.SLABORRAW_KV.put(key, JSON.stringify(found), { expirationTtl: 60 * 60 * 24 * 7 })
      return found
    }
    const pokemon = await pokemonImage(query)
    if (pokemon) {
      const found = { imageUrl: pokemon, source: 'pokemon' as const }
      if (env.SLABORRAW_KV) await env.SLABORRAW_KV.put(key, JSON.stringify(found), { expirationTtl: 60 * 60 * 24 * 7 })
      return found
    }
  } catch {
    // Fall through to the stock image search.
  }
  const stock = await bingStockImage(stockCardFromQuery(query))
  if (stock) {
    const found = { imageUrl: stock, source: 'bing' as const }
    if (env.SLABORRAW_KV) await env.SLABORRAW_KV.put(key.replace('cardimg:', 'cardimg:v2:'), JSON.stringify(found), { expirationTtl: 60 * 60 * 24 * 30 })
    return found
  }
  return { imageUrl: null, source: null }
}

export function stockCardFromQuery(query: CardImageQuery): SoldCard {
  const variant = (query.variant ?? '').trim()
  const run = variant.match(/\/\s*(\d+)\s*$/)?.[0]?.replace(/\s+/g, '') ?? null
  const parallel = variant.replace(/\/\s*\d+\s*$/, '').trim()
  return {
    year: query.year || undefined,
    setName: query.set || undefined,
    playerOrPokemon: query.player || undefined,
    cardNumber: query.number || undefined,
    officialParallel: parallel && !/^base$/i.test(parallel) ? parallel : null,
    printRun: run,
    sportOrCategory: query.sport || null,
  }
}

export interface BingImageHit {
  imageUrl: string
  title: string
  pageUrl: string
}

function decodeEntities(text: string): string {
  return text
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
}

export function parseBingImages(html: string): BingImageHit[] {
  const hits: BingImageHit[] = []
  const seen = new Set<string>()
  for (const match of html.matchAll(/\sm="(\{[^"]*murl[^"]*\})"/g)) {
    try {
      const data = JSON.parse(decodeEntities(match[1]!)) as { murl?: string; t?: string; desc?: string; purl?: string }
      const imageUrl = data.murl ?? ''
      if (!/^https:\/\//i.test(imageUrl) || seen.has(imageUrl)) continue
      seen.add(imageUrl)
      hits.push({ imageUrl, title: data.t || data.desc || '', pageUrl: data.purl ?? '' })
    } catch {
      // Skip malformed result metadata.
    }
  }
  return hits
}

/** Plain "Refractor" is stripped to nothing by the sold-title key, so check it directly for stock images. */
function imageTitleMatches(title: string, card: SoldCard): boolean {
  const parallel = (card.officialParallel ?? '').trim()
  if (/^refractor$/i.test(parallel)) {
    if (!/\brefractor\b/i.test(title)) return false
    if (/\b(blue|green|purple|gold|orange|black|red|pink|aqua|yellow|white|prism|raywave|ray wave|wave|pulsar|x-fractor|xfractor)\b/i.test(title)) return false
    return saleRejectReason(title.replace(/\brefractors?\b/gi, ' '), { ...card, officialParallel: null }, 'raw') == null
  }
  return saleRejectReason(title, card, 'raw') == null
}

const IMAGE_HOSTS = [/(^|\.)ebayimg\.com$/i, /(^|\.)pricecharting\.com$/i, /^images\.pokemontcg\.io$/i, /(^|\.)tcgplayer\.com$/i]

function imageHostAllowed(url: string): boolean {
  try {
    const host = new URL(url).hostname
    return IMAGE_HOSTS.some((pattern) => pattern.test(host))
  } catch {
    return false
  }
}

/**
 * Pick a stock image whose listing title is the exact card: same player, year, set, number, parallel and print run.
 * Raw listing photos are preferred over slab photos; lots, reprints and "pick your card" listings are never used.
 */
export function pickStockImage(hits: BingImageHit[], card: SoldCard): string | null {
  const number = (card.cardNumber ?? '').replace(/^#/, '').trim().toLowerCase()
  const gradedOk = (title: string) => {
    const stripped = title.replace(/\b(psa|bgs|sgc|cgc|tag|ace|beckett)\s*\d+(\.\d)?\b/gi, ' ')
    return imageTitleMatches(stripped, card)
  }
  const ranked: Array<{ url: string; score: number }> = []
  for (const hit of hits) {
    if (!imageHostAllowed(hit.imageUrl) || !hit.title) continue
    if (/\b(bundle|price|prices|variation)\b/i.test(hit.title) && !/variation/i.test(card.officialParallel ?? '')) continue
    if (/special illustration|\bsir\b/i.test(hit.title) && !/special illustration|sir/i.test(`${card.officialParallel ?? ''} ${card.subsetInsert ?? ''}`)) continue
    const raw = imageTitleMatches(hit.title, card)
    if (!raw && !gradedOk(hit.title)) continue
    const slab = /\b(psa|bgs|sgc|cgc|tag|ace|beckett)\s*\d/i.test(hit.title)
    let score = raw && !slab ? 10 : 4
    const title = hit.title.toLowerCase()
    if (number && (title.includes('#' + number) || new RegExp('\\b' + number.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b').test(title))) score += 3
    if (/ebayimg\.com/i.test(hit.imageUrl)) score += 1
    if (/s-l(1600|960|500)/i.test(hit.imageUrl)) score += 1
    ranked.push({ url: hit.imageUrl, score })
  }
  ranked.sort((a, b) => b.score - a.score)
  return ranked[0]?.url ?? null
}

export function stockImageQuery(card: SoldCard): string {
  const pokemon = /pokemon/i.test(card.sportOrCategory ?? '') || /pokemon/i.test(card.setName ?? '')
  const parallel = card.officialParallel && !/^base$/i.test(card.officialParallel) ? card.officialParallel : ''
  return [
    pokemon ? 'Pokemon' : '',
    card.year,
    card.manufacturer && !(card.setName ?? '').toLowerCase().includes(card.manufacturer.toLowerCase()) ? card.manufacturer : '',
    card.setName,
    !pokemon && card.sportOrCategory && !/other/i.test(card.sportOrCategory) && !(card.setName ?? '').toLowerCase().includes(card.sportOrCategory.toLowerCase()) ? card.sportOrCategory : '',
    card.playerOrPokemon,
    card.cardNumber ? (card.cardNumber.includes('/') ? card.cardNumber.replace(/^#/, '') : `#${card.cardNumber.replace(/^#/, '')}`) : '',
    parallel,
    card.printRun ?? '',
  ].map((part) => (part ?? '').trim()).filter(Boolean).join(' ')
}

export async function bingStockImage(card: SoldCard): Promise<string | null> {
  const query = stockImageQuery(card)
  if (!query) return null
  try {
    const response = await fetch(`https://www.bing.com/images/search?${new URLSearchParams({ q: query, form: 'HDRSC2' })}`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
        Accept: 'text/html',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    })
    if (!response.ok) return null
    return pickStockImage(parseBingImages(await response.text()), card)
  } catch {
    return null
  }
}
