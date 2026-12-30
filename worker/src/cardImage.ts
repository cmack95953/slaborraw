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
  source: 'ebay' | 'pokemon' | null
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
  const key = `cardimg:${cardImageKey(query)}`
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
    return { imageUrl: null, source: null }
  }
  return { imageUrl: null, source: null }
}
