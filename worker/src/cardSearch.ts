import { cardImageTitle, lookupCardImage, type CardImageQuery } from './cardImage'
import { callGrok, extractJson } from './xai'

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

export function parseListingTitle(title: string, query: string): Pick<SearchCard, 'year' | 'setName' | 'player' | 'cardNumber'> {
  const year = title.match(/\b((?:19|20)\d{2}(?:-\d{2})?)\b/)?.[0] || query.match(/\b((?:19|20)\d{2})\b/)?.[0] || ''
  const cardNumber = title.match(/#\s*([A-Za-z0-9./-]+)/)?.[1] || query.match(/#\s*([A-Za-z0-9./-]+)/)?.[1] || ''
  const withoutNoise = title
    .replace(/\b(19|20)\d{2}(?:-\d{2})?\b/g, ' ')
    .replace(/#\s*[A-Za-z0-9./-]+/g, ' ')
    .replace(/\b(PSA|BGS|SGC|CGC|TAG)\s*\d+(\.\d+)?\b/gi, ' ')
    .replace(/\b(raw|refractor|prizm|chrome|holo|auto|rc|rookie)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  const playerGuess = withoutNoise.split(' ').slice(-3).join(' ') || query
  const setName = title
    .replace(year, ' ')
    .replace(playerGuess, ' ')
    .replace(/#\s*[A-Za-z0-9./-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return { year, setName, player: playerGuess, cardNumber }
}

export async function searchCards(
  query: string,
  env: { SLABORRAW_KV?: KVNamespace; EBAY_CLIENT_ID?: string; EBAY_CLIENT_SECRET?: string; XAI_API_KEY?: string; RESEARCH_MODEL?: string; MODEL?: string },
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
          ...parseListingTitle(title, q),
          imageUrl: item.image?.imageUrl ?? null,
          price: item.price?.value ? Number(item.price.value) : null,
          url: item.itemWebUrl ?? null,
        }
      })
    }
  }
  if (!cards.length && env.XAI_API_KEY) {
    cards = await searchCardsWithGrok(q, env)
  }
  if (!cards.length) {
    const image = await lookupCardImage({ player: q, set: q }, env)
    cards = [{
      id: q,
      title: q,
      year: q.match(/\b(19|20)\d{2}\b/)?.[0] || '',
      setName: '',
      player: q,
      cardNumber: q.match(/#\s*([A-Za-z0-9./-]+)/)?.[1] || '',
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

async function searchCardsWithGrok(
  query: string,
  env: { XAI_API_KEY?: string; RESEARCH_MODEL?: string; MODEL?: string },
): Promise<SearchCard[]> {
  if (!env.XAI_API_KEY) return []
  try {
    const result = await callGrok({
      apiKey: env.XAI_API_KEY,
      model: env.RESEARCH_MODEL || env.MODEL || 'grok-4.20-0309-non-reasoning',
      search: true,
      system: 'Find real trading cards that match the query. Use web search. Return JSON only: {"cards":[{"title":"2024 Topps Chrome Paul Skenes #USC88","year":"2024","setName":"Topps Chrome","player":"Paul Skenes","cardNumber":"USC88"}]}. Max 8. Do not invent cards.',
      text: `Query: ${query}`,
      format: {
        name: 'card_search',
        schema: {
          type: 'object',
          additionalProperties: false,
          required: ['cards'],
          properties: {
            cards: {
              type: 'array',
              items: {
                type: 'object',
                additionalProperties: false,
                required: ['title', 'year', 'setName', 'player', 'cardNumber'],
                properties: {
                  title: { type: 'string' },
                  year: { type: 'string' },
                  setName: { type: 'string' },
                  player: { type: 'string' },
                  cardNumber: { type: 'string' },
                },
              },
            },
          },
        },
      },
    })
    const parsed = JSON.parse(extractJson(result.text) || '{}') as { cards?: Array<Partial<SearchCard>> }
    return (parsed.cards ?? []).slice(0, 8).map((card, index) => ({
      id: `${query}-${index}`,
      title: card.title || query,
      year: card.year || '',
      setName: card.setName || '',
      player: card.player || query,
      cardNumber: card.cardNumber || '',
      imageUrl: null,
      price: null,
      url: null,
    }))
  } catch {
    return []
  }
}

export async function recentSales(
  query: CardImageQuery & { grade?: string },
  env: { EBAY_CLIENT_ID?: string; EBAY_CLIENT_SECRET?: string; XAI_API_KEY?: string; RESEARCH_MODEL?: string; MODEL?: string },
): Promise<RecentSale[]> {
  const q = [cardImageTitle(query), query.grade].filter(Boolean).join(' ')
  const token = await ebayToken(env.EBAY_CLIENT_ID, env.EBAY_CLIENT_SECRET)
  if (token) {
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
  }
  const grokSales = await soldSalesWithGrok(q, env)
  if (grokSales.length) return grokSales
  if (!token) return []
  const params = new URLSearchParams({ q, limit: '8' })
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

async function soldSalesWithGrok(
  query: string,
  env: { XAI_API_KEY?: string; RESEARCH_MODEL?: string; MODEL?: string },
): Promise<RecentSale[]> {
  if (!env.XAI_API_KEY) return []
  try {
    const result = await callGrok({
      apiKey: env.XAI_API_KEY,
      model: env.RESEARCH_MODEL || env.MODEL || 'grok-4.20-0309-non-reasoning',
      search: true,
      system: 'Find recent sold listings for this card. Search eBay sold, 130point, PriceCharting, Card Ladder, and Alt. Return JSON only: {"sales":[{"title":"...","price":12.5,"soldAt":"2026-01-01","url":"https://...","platform":"eBay"}]}. Max 8. Use live sold data only.',
      text: `Card: ${query}`,
      format: {
        name: 'recent_sales',
        schema: {
          type: 'object',
          additionalProperties: false,
          required: ['sales'],
          properties: {
            sales: {
              type: 'array',
              items: {
                type: 'object',
                additionalProperties: false,
                required: ['title', 'price', 'soldAt', 'url', 'platform'],
                properties: {
                  title: { type: 'string' },
                  price: { type: ['number', 'null'] },
                  soldAt: { type: ['string', 'null'] },
                  url: { type: 'string' },
                  platform: { type: 'string' },
                },
              },
            },
          },
        },
      },
    })
    const parsed = JSON.parse(extractJson(result.text) || '{}') as { sales?: RecentSale[] }
    return (parsed.sales ?? []).filter((sale) => sale.url).slice(0, 8)
  } catch {
    return []
  }
}
