import { cardImageTitle, lookupCardImage, type CardImageQuery } from './cardImage'

export interface SearchCard {
  id: string
  title: string
  year: string
  setName: string
  player: string
  cardNumber: string
  imageUrl: string | null
  price: number | null
  url: string | null
}

export interface RecentSale {
  title: string
  price: number | null
  soldAt: string | null
  url: string
  platform: string
}

async function ebayToken(clientId?: string, clientSecret?: string): Promise<string | null> {
  if (!clientId || !clientSecret) return null
  const response = await fetch('https://api.ebay.com/identity/v1/oauth2/token', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${btoa(`${clientId}:${clientSecret}`)}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials&scope=' + encodeURIComponent('https://api.ebay.com/oauth/api_scope'),
  })
  if (!response.ok) return null
  const data = (await response.json()) as { access_token?: string }
  return data.access_token ?? null
}

function parseTitle(title: string, query: string): Pick<SearchCard, 'year' | 'setName' | 'player' | 'cardNumber'> {
  const year = title.match(/\b(19|20)\d{2}\b/)?.[0] || query.match(/\b(19|20)\d{2}\b/)?.[0] || ''
  const cardNumber = title.match(/#\s*([A-Za-z0-9-]+)/)?.[1] || ''
  return { year, setName: '', player: query, cardNumber }
}

export async function searchCards(
  query: string,
  env: { SLABORRAW_KV?: KVNamespace; EBAY_CLIENT_ID?: string; EBAY_CLIENT_SECRET?: string },
): Promise<SearchCard[]> {
  const q = query.trim().slice(0, 80)
  if (q.length < 2) return []
  const cacheKey = `cardsearch:${q.toLowerCase()}`
  const cached = env.SLABORRAW_KV ? await env.SLABORRAW_KV.get(cacheKey) : null
  if (cached) {
    const parsed = JSON.parse(cached) as SearchCard[]
    if (parsed.length) return parsed
  }
  const token = await ebayToken(env.EBAY_CLIENT_ID, env.EBAY_CLIENT_SECRET)
  let cards: SearchCard[] = []
  if (token) {
    const params = new URLSearchParams({ q, limit: '12' })
    const response = await fetch(`https://api.ebay.com/buy/browse/v1/item_summary/search?${params}`, {
      headers: { Authorization: `Bearer ${token}`, 'X-EBAY-C-MARKETPLACE-ID': 'EBAY_US' },
    })
    if (response.ok) {
      const data = (await response.json()) as {
        itemSummaries?: Array<{
          itemId?: string
          title?: string
          itemWebUrl?: string
          price?: { value?: string }
          image?: { imageUrl?: string }
        }>
      }
      cards = (data.itemSummaries ?? []).map((item, index) => {
        const title = item.title || q
        return {
          id: item.itemId || `${q}-${index}`,
          title,
          ...parseTitle(title, q),
          imageUrl: item.image?.imageUrl ?? null,
          price: item.price?.value ? Number(item.price.value) : null,
          url: item.itemWebUrl ?? null,
        }
      })
    }
  }
  if (!cards.length) {
    const image = await lookupCardImage({ player: q, set: q }, env)
    cards = [{
      id: q,
      title: q,
      year: q.match(/\b(19|20)\d{2}\b/)?.[0] || '',
      setName: '',
      player: q,
      cardNumber: q.match(/#\s*([A-Za-z0-9-]+)/)?.[1] || '',
      imageUrl: image.imageUrl,
      price: null,
      url: null,
    }]
  }
  if (env.SLABORRAW_KV && cards.length) {
    await env.SLABORRAW_KV.put(cacheKey, JSON.stringify(cards), { expirationTtl: 60 * 60 * 6 })
  }
  return cards
}

export async function recentSales(
  query: CardImageQuery,
  env: { EBAY_CLIENT_ID?: string; EBAY_CLIENT_SECRET?: string },
): Promise<RecentSale[]> {
  const token = await ebayToken(env.EBAY_CLIENT_ID, env.EBAY_CLIENT_SECRET)
  if (!token) return []
  const q = cardImageTitle(query)
  const params = new URLSearchParams({ q, limit: '8' })
  const sold = await fetch(`https://api.ebay.com/buy/marketplace_insights/v1_beta/item_sales/search?${params}`, {
    headers: { Authorization: `Bearer ${token}`, 'X-EBAY-C-MARKETPLACE-ID': 'EBAY_US' },
  })
  if (sold.ok) {
    const data = (await sold.json()) as {
      itemSales?: Array<{ title?: string; lastSoldPrice?: { value?: string }; lastSoldDate?: string; itemWebUrl?: string }>
    }
    const sales = (data.itemSales ?? []).map((item) => ({
      title: item.title || q,
      price: item.lastSoldPrice?.value ? Number(item.lastSoldPrice.value) : null,
      soldAt: item.lastSoldDate ?? null,
      url: item.itemWebUrl || `https://www.ebay.com/sch/i.html?_nkw=${encodeURIComponent(q)}&LH_Sold=1&LH_Complete=1`,
      platform: 'eBay',
    }))
    if (sales.length) return sales
  }
  const active = await fetch(`https://api.ebay.com/buy/browse/v1/item_summary/search?${params}`, {
    headers: { Authorization: `Bearer ${token}`, 'X-EBAY-C-MARKETPLACE-ID': 'EBAY_US' },
  })
  if (!active.ok) return []
  const data = (await active.json()) as {
    itemSummaries?: Array<{ title?: string; price?: { value?: string }; itemWebUrl?: string }>
  }
  return (data.itemSummaries ?? []).slice(0, 6).map((item) => ({
    title: item.title || q,
    price: item.price?.value ? Number(item.price.value) : null,
    soldAt: null,
    url: item.itemWebUrl || `https://www.ebay.com/sch/i.html?_nkw=${encodeURIComponent(q)}`,
    platform: 'eBay',
  }))
}
