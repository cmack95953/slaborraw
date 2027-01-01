import { listingUrlAllowed, parseEbaySoldHtml } from './soldComps'

export interface ActiveListing {
  id: string
  title: string
  url: string
  imageUrl: string | null
  format: 'auction' | 'bin'
  price: number
  shipping: number | null
  bidCount: number | null
  endsAt: string | null
  source: 'ebay'
  seller?: string | null
  sellerFeedbackPct?: number | null
  sellerFeedbackScore?: number | null
}

function decode(text: string): string {
  return text
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function parseMoney(text: string): number | null {
  const match = text.replace(/,/g, '').match(/\$?\s*(\d+(?:\.\d{1,2})?)/)
  if (!match) return null
  const price = Number(match[1])
  return Number.isFinite(price) && price >= 0 ? price : null
}

function parseShipping(block: string): number | null {
  const text = decode(block)
  if (/\bfree\s+(?:shipping|delivery|postage)\b/i.test(text) || /\bfree\s+s\s*&\s*h\b/i.test(text)) return 0
  const plus = text.match(/\+\s*\$?\s*(\d+(?:\.\d{1,2})?)\s*(?:shipping|delivery|postage)/i)
  if (plus) return Number(plus[1])
  const ship = text.match(/\$?\s*(\d+(?:\.\d{1,2})?)\s*(?:shipping|delivery)/i)
  if (ship) return Number(ship[1])
  return null
}

function parseEndsAt(block: string, now = Date.now()): string | null {
  const text = decode(block)
  const stamp = text.match(/\b((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2},\s+\d{4}(?:\s+\d{1,2}:\d{2}\s*(?:AM|PM)?)?)/i)
  if (stamp) {
    const parsed = Date.parse(stamp[1]!)
    if (Number.isFinite(parsed)) return new Date(parsed).toISOString()
  }
  const left = text.match(/(?:(\d+)\s*d)?\s*(?:(\d+)\s*h)?\s*(?:(\d+)\s*m)?(?:\s*left)?/i)
  if (left && (left[1] || left[2] || left[3]) && /left|d\s|h\s|m\s/i.test(text)) {
    const ms = (Number(left[1] || 0) * 86400 + Number(left[2] || 0) * 3600 + Number(left[3] || 0) * 60) * 1000
    if (ms > 0) return new Date(now + ms).toISOString()
  }
  return null
}

function itemId(url: string): string | null {
  return url.match(/\/itm\/(?:[^/?#]+\/)?(\d+)/i)?.[1] ?? null
}

function listingFromBlock(block: string, format: 'auction' | 'bin'): ActiveListing | null {
  const title = decode(
    block.match(/(?:s-item__title|s-card__title|su-card-container__title)[^>]*>([\s\S]*?)<\/(?:div|span|h3|a)>/i)?.[1]
    || block.match(/aria-label="([^"]+)"/i)?.[1]
    || '',
  )
  if (!title || /^shop on ebay$/i.test(title) || /^results matching fewer words$/i.test(title)) return null
  const href = block.match(/https:\/\/(?:(?:www|m)\.)?ebay\.com\/itm\/(?:[^"?#\s/]+\/)?\d+/i)?.[0] || ''
  if (!href || !listingUrlAllowed(href, 'eBay')) return null
  const price = parseMoney(decode(block.match(/(?:s-item__price|s-card__price|su-card-container__price)[^>]*>([\s\S]*?)<\/(?:span|div)>/i)?.[1] || ''))
  if (price == null || price <= 0) return null
  const imageUrl = block.match(/<img[^>]+(?:src|data-src)="(https:[^"]+)"/i)?.[1] || null
  const bids = decode(block).match(/(\d+)\s+bids?/i)
  const auction = format === 'auction' || /\b\d+\s+bids?\b/i.test(block) || /\btime left\b/i.test(block)
  return {
    id: itemId(href) || href,
    title,
    url: href.split('?')[0]!,
    imageUrl,
    format: auction ? 'auction' : 'bin',
    price,
    shipping: parseShipping(block),
    bidCount: bids ? Number(bids[1]) : auction ? 0 : null,
    endsAt: auction ? parseEndsAt(block) : null,
    source: 'ebay',
  }
}

export function parseEbayActiveHtml(html: string, format: 'auction' | 'bin'): ActiveListing[] {
  const listings: ActiveListing[] = []
  const blocks = html.split(/<li\b[^>]*>/i).slice(1)
  for (const block of blocks) {
    const listing = listingFromBlock(block, format)
    if (listing) listings.push(listing)
  }
  if (!listings.length) {
    for (const sale of parseEbaySoldHtml(html)) {
      listings.push({
        id: itemId(sale.url) || sale.url,
        title: sale.title,
        url: sale.url,
        imageUrl: sale.imageUrl ?? null,
        format,
        price: sale.price,
        shipping: null,
        bidCount: format === 'auction' ? 0 : null,
        endsAt: null,
        source: 'ebay',
      })
    }
  }
  const seen = new Set<string>()
  return listings.filter((listing) => {
    if (seen.has(listing.id)) return false
    seen.add(listing.id)
    return true
  })
}

export function ebayActiveSearchUrl(query: string, format: 'auction' | 'bin', minPrice = 200): string {
  const params = new URLSearchParams({
    _nkw: query,
    _udlo: String(minPrice),
    _sop: format === 'auction' ? '1' : '15',
    rt: 'nc',
  })
  if (format === 'auction') params.set('LH_Auction', '1')
  else params.set('LH_BIN', '1')
  return `https://www.ebay.com/sch/i.html?${params.toString()}`
}
