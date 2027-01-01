import { cardQuery } from './prompt'
import { hobbyParallel, normalizePrintRun, parallelKey } from './parallelAlias'
import { callGrok, extractJson } from './xai'

export interface SoldSale {
  title: string
  price: number
  soldAt: string | null
  url: string
  platform: string
  imageUrl?: string | null
}

export interface SoldCard {
  year?: string
  manufacturer?: string
  setName?: string
  subsetInsert?: string | null
  playerOrPokemon?: string
  officialParallel?: string | null
  cardNumber?: string
  printRun?: string | null
  sportOrCategory?: string | null
  language?: string | null
  isAuto?: boolean
  isRelic?: boolean
  relicType?: string | null
}

export interface SoldComp {
  average: number | null
  saleCount: number
  sourceTag: 'exact' | 'estimated'
  estimationMethod: string | null
}

export interface EbaySoldEnv {
  EBAY_CLIENT_ID?: string
  EBAY_CLIENT_SECRET?: string
  EBAY_ENV?: string
  XAI_API_KEY?: string
  RESEARCH_MODEL?: string
  MODEL?: string
  SLABORRAW_KV?: {
    get(key: string): Promise<string | null>
    put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>
  }
}

export type SoldSource = 'ebay-sold-page' | 'ebay-insights' | 'xai-listings' | 'none'

const RECENCY_CAP = 5

const NO_SALES: SoldComp = {
  average: null,
  saleCount: 0,
  sourceTag: 'exact',
  estimationMethod: 'No sales found',
}

function isPokemonCard(card: SoldCard): boolean {
  if ((card.sportOrCategory ?? '').toLowerCase() === 'pokemon') return true
  const num = (card.cardNumber ?? '').trim()
  if (/^\d+\/\d+$/.test(num)) return true
  const hay = `${card.manufacturer ?? ''} ${card.setName ?? ''}`.toLowerCase()
  return /\b(pokemon|pokémon|scarlet|violet|sword|shield|151|prismatic|surging sparks|evolving skies|crown zenith|paldea|obsidian flames)\b/.test(hay)
}

function cleanSetParts(card: SoldCard): { year: string; manufacturer: string; setName: string } {
  let year = (card.year ?? '').trim()
  let manufacturer = (card.manufacturer ?? '').trim()
  let setName = (card.setName ?? '').trim()

  const leadYear = setName.match(/^((?:19|20)\d{2})\b\s*/)
  if (leadYear) {
    if (!year) year = leadYear[1]!
    setName = setName.slice(leadYear[0].length).trim()
  }
  if (year) {
    const dupYear = new RegExp(`^${year}\\b\\s*`, 'i')
    while (dupYear.test(setName)) setName = setName.replace(dupYear, '').trim()
  }
  if (manufacturer) {
    const dupBrand = new RegExp(`^${manufacturer.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b\\s*`, 'i')
    while (dupBrand.test(setName)) setName = setName.replace(dupBrand, '').trim()
  }
  return { year, manufacturer, setName }
}

export function soldQuery(card: SoldCard, grade?: 'raw' | 'psa9' | 'psa10'): string {
  const pokemon = isPokemonCard(card)
  const { year, manufacturer, setName } = cleanSetParts(card)
  const parallel = hobbyParallel(card.officialParallel) ?? card.officialParallel ?? null
  const printRun = normalizePrintRun(card.printRun) ?? card.printRun ?? null

  // Strip trailing sport word from setName for eBay search so listings that omit "Football"/"Baseball" still match.
  const searchSet = setName.replace(/\s+(football|baseball|basketball|hockey|soccer)$/i, '').trim() || setName
  const hasNumberedParallel = Boolean(parallel && printRun)

  const base = pokemon
    ? [
        'Pokemon',
        searchSet,
        card.playerOrPokemon,
        card.cardNumber ? card.cardNumber.replace(/^#/, '') : '',
        parallel,
        card.language && card.language.toLowerCase() !== 'english' ? card.language : '',
      ].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim()
    : cardQuery({
        ...card,
        year,
        manufacturer,
        setName: searchSet,
        officialParallel: parallel,
        printRun,
        cardNumber: hasNumberedParallel ? '' : card.cardNumber,
      })

  if (grade === 'psa10') return `${base} PSA 10`.trim()
  if (grade === 'psa9') return `${base} PSA 9`.trim()
  return base
}

/** Query variants for sold search: RayWave/Wave spellings both ways, with and without the card number. */
export function soldQueryVariants(card: SoldCard, grade?: 'raw' | 'psa9' | 'psa10'): string[] {
  const primary = soldQuery(card, grade)
  const out: string[] = [primary]
  const add = (q: string) => {
    const clean = q.replace(/\s+/g, ' ').trim()
    if (clean && !out.some((item) => item.toLowerCase() === clean.toLowerCase())) out.push(clean)
  }
  if (/raywave/i.test(primary)) {
    add(primary.replace(/raywave/gi, 'Ray Wave'))
    add(primary.replace(/raywave/gi, 'Wave'))
  } else if (/\bwave\b/i.test(primary)) {
    add(primary.replace(/\bwave\b/gi, 'RayWave'))
  }
  const number = (card.cardNumber ?? '').replace(/^#/, '').trim()
  const parallel = hobbyParallel(card.officialParallel) ?? card.officialParallel
  const player = card.playerOrPokemon ?? ''
  if (number && parallel && player && !primary.includes('#' + number)) {
    add(primary.replace(player, player + ' #' + number))
  }
  if (parallel && /raywave|wave/i.test(parallel)) {
    const noColor = primary.replace(/\b(blue|green|purple|gold|orange|black|red|white)\s+(raywave|ray wave|wave)\b/i, '$2')
    if (noColor !== primary) add(noColor)
  }
  return out.slice(0, 4)
}

export function ebaySoldSearchUrl(query: string): string {
  const params = new URLSearchParams({
    _nkw: query,
    LH_Sold: '1',
    LH_Complete: '1',
    _sop: '13',
  })
  return `https://www.ebay.com/sch/i.html?${params.toString()}`
}

function tokens(value: string): string[] {
  return value.toLowerCase().replace(/refractor/g, 'ref').replace(/ray[\s-]?wave/g, 'raywave').replace(/[^a-z0-9/]+/g, ' ').split(/\s+/).filter(Boolean)
}

function normalizeTitle(value: string): string {
  return tokens(value).join(' ')
}

function hasPrintRun(title: string, printRun: string | null | undefined): boolean {
  const normalized = normalizePrintRun(printRun)
  if (!normalized) return true
  const denom = normalized.replace(/^\//, '').toLowerCase()
  const hay = title.toLowerCase()
  return hay.includes(`/${denom}`) || hay.includes(`#/${denom}`) || new RegExp(`(?:^|[^0-9])${denom}(?:[^0-9]|$)`).test(hay)
}

function parallelMatches(title: string, parallel: string | null | undefined, pokemon: boolean): boolean {
  const wanted = parallelKey(parallel)
  if (!wanted) {
    if (pokemon) return true
    const hay = normalizeTitle(title)
    return !/\b(ref|raywave|prizm|x fractor|xfractor|superfractor|gold|orange|red|blue|green|purple|aqua|pink|wave|pulsar|geometric|lava|leather|speckle|mojo|shimmer|prism)\b/i.test(hay)
  }
  const titleKey = parallelKey(title)
  return wanted.split(' ').every((token) => titleKey.includes(token) || normalizeTitle(title).includes(token))
}

function explicitCardNumbers(title: string): string[] {
  return [...title.matchAll(/#\s*([a-z0-9/-]+)/gi)].map((match) => match[1]!.toLowerCase())
}

function slashCardNumbers(title: string): string[] {
  return [...title.matchAll(/\b(\d{1,3}\/\d{1,3})\b/g)].map((match) => match[1]!.toLowerCase())
}

function brandMatches(title: string, card: SoldCard, pokemon: boolean): boolean {
  const hay = title.toLowerCase()
  if (pokemon) return true
  const brand = `${card.manufacturer ?? ''} ${card.setName ?? ''}`.toLowerCase()
  if (brand.includes('topps') && !/\btopps\b/.test(hay)) return false
  if (brand.includes('chrome') && !/\bchrome\b/.test(hay)) return false
  if (brand.includes('panini') && !/\bpanini\b/.test(hay)) return false
  if (brand.includes('bowman') && !/\bbowman\b/.test(hay)) return false
  if (brand.includes('prizm') && !/\bprizm\b/.test(hay)) return false
  return true
}

export type ExactSaleGrade = 'raw' | 'psa9' | 'psa10' | { grader: string; grade: string }

export function saleRejectReason(title: string, card: SoldCard, grade: ExactSaleGrade = 'raw'): string | null {
  const pokemon = isPokemonCard(card)
  const hay = normalizeTitle(title)
  if (/\b(lot|reprint|reprints|custom|digital|break|pick your|you pick|complete your set)\b/i.test(hay)) return 'lot or reprint'
  const player = tokens(card.playerOrPokemon ?? '')
  if (player.length && !player.every((part) => hay.includes(part))) return 'player'
  if (card.year) {
    if (pokemon) {
      const years = [...title.matchAll(/\b((?:19|20)\d{2})\b/g)].map((m) => m[1]!)
      if (years.length && !years.includes(card.year)) return 'year'
    } else if (!title.includes(card.year)) {
      return 'year'
    }
  }
  if (!brandMatches(title, card, pokemon)) return 'set'
  const number = (card.cardNumber ?? '').replace(/^#/, '').trim().toLowerCase()
  if (number) {
    if (number.includes('/')) {
      const slashes = slashCardNumbers(title)
      if (slashes.length && !slashes.includes(number)) return 'card number'
    } else {
      const explicit = explicitCardNumbers(title)
      if (explicit.length && !explicit.includes(number)) return 'card number'
    }
  }
  if (!parallelMatches(title, card.officialParallel, pokemon)) return 'parallel'
  if (normalizePrintRun(card.printRun) && !hasPrintRun(title, card.printRun)) return 'print run'
  if (card.isAuto && !/\b(auto|autograph|signed)\b/i.test(title)) return 'not auto'
  if (!card.isAuto && /\b(auto|autograph)\b/i.test(title)) return 'auto mismatch'
  const graded = /\b(psa|bgs|sgc|cgc|tag)\s*\d/i.test(title)
  if (grade === 'raw' && graded) return 'graded'
  if (grade === 'psa10' && !/\bpsa\s*10\b/i.test(title)) return 'not PSA 10'
  if (grade === 'psa9' && !/\bpsa\s*9\b/i.test(title)) return 'not PSA 9'
  if (typeof grade === 'object') {
    const wanted = `${grade.grader} ${grade.grade}`.trim()
    const found = title.match(/\b(PSA|BGS|SGC|CGC|TAG)\s*(\d+(?:\.\d+)?)\b/i)
    if (!found) return 'ungraded'
    const actual = `${found[1]} ${found[2]}`
    if (actual.toLowerCase() !== wanted.toLowerCase()) return 'grade mismatch'
  }
  return null
}

export function saleMatchesCard(title: string, card: SoldCard, grade: ExactSaleGrade = 'raw'): boolean {
  return saleRejectReason(title, card, grade) == null
}

function soldTimestamp(soldAt: string | null | undefined): number {
  if (!soldAt) return 0
  const parsed = Date.parse(soldAt)
  return Number.isFinite(parsed) ? parsed : 0
}

export function sortRecentSales(sales: SoldSale[]): SoldSale[] {
  return [...sales].sort((a, b) => soldTimestamp(b.soldAt) - soldTimestamp(a.soldAt))
}

export function compFromSales(sales: SoldSale[]): SoldComp {
  const recent = sortRecentSales(sales)
    .filter((sale) => Number.isFinite(sale.price) && sale.price > 0)
    .slice(0, RECENCY_CAP)
  if (!recent.length) return NO_SALES
  const average = Math.round((recent.reduce((sum, sale) => sum + sale.price, 0) / recent.length) * 100) / 100
  return { average, saleCount: recent.length, sourceTag: 'exact', estimationMethod: null }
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

function parsePrice(text: string): number | null {
  const match = text.replace(/,/g, '').match(/\$?\s*(\d+(?:\.\d{1,2})?)/)
  if (!match) return null
  const price = Number(match[1])
  return Number.isFinite(price) && price > 0 ? price : null
}

function saleFromBlock(block: string): SoldSale | null {
  const title = decode(
    block.match(/(?:s-item__title|s-card__title|su-card-container__title)[^>]*>([\s\S]*?)<\/(?:div|span|h3|a)>/i)?.[1]
    || block.match(/aria-label="([^"]+)"/i)?.[1]
    || '',
  )
  if (!title || /^shop on ebay$/i.test(title) || /^results matching fewer words$/i.test(title)) return null
  const price = parsePrice(decode(block.match(/(?:s-item__price|s-card__price|su-card-container__price)[^>]*>([\s\S]*?)<\/(?:span|div)>/i)?.[1] || block))
  const href = block.match(/https:\/\/(?:(?:www|m)\.)?ebay\.com\/itm\/(?:[^"?#\s/]+\/)?\d+/i)?.[0] || ''
  const soldAt = decode(block.match(/Sold\s+([A-Za-z]{3}\s+\d{1,2},\s+\d{4})/i)?.[1] || '') || null
  const imageUrl = block.match(/<img[^>]+(?:src|data-src)="(https:[^"]+)"/i)?.[1] || null
  if (!price || !href) return null
  return { title, price, soldAt, url: href, platform: 'eBay', imageUrl }
}

export function parseEbaySoldHtml(html: string): SoldSale[] {
  const sales: SoldSale[] = []
  const ld = [...html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)]
  for (const match of ld) {
    try {
      const parsed = JSON.parse(match[1]) as { itemListElement?: Array<{ item?: { name?: string; url?: string; image?: string; offers?: { price?: string | number } } }> } | Array<{ name?: string; url?: string }>
      const items = Array.isArray(parsed) ? parsed : parsed.itemListElement?.map((entry) => entry.item).filter(Boolean) ?? []
      for (const item of items) {
        const price = Number((item as { offers?: { price?: string | number } }).offers?.price)
        const url = (item as { url?: string }).url || ''
        const title = (item as { name?: string }).name || ''
        if (title && url.includes('/itm/') && Number.isFinite(price) && price > 0) {
          sales.push({ title, price, soldAt: null, url: url.split('?')[0], platform: 'eBay', imageUrl: (item as { image?: string }).image || null })
        }
      }
    } catch {
      // Fall through to markup parsing.
    }
  }
  const blocks = html.split(/<li\b[^>]*>/i).slice(1)
  for (const block of blocks) {
    const sale = saleFromBlock(block)
    if (sale) sales.push(sale)
  }
  const seen = new Set<string>()
  return sales.filter((sale) => {
    const key = ebayItemKey(sale.url) ?? sale.url
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

export function ebayPageBlocked(status: number, html: string): boolean {
  if (status !== 200 || html.length < 2000) return true
  return /pardon our interruption|captcha|bot challenge|error page \| ebay|splashui\/challenge|something went wrong on our end/i.test(html)
}

function ebayItemKey(url: string): string | null {
  const match = url.match(/ebay\.com\/itm\/(?:[^/?#]+\/)?(\d+)/i)
  return match ? `ebay:${match[1]}` : null
}

const TRUSTED_COMP_HOSTS = [
  '130point.com',
  'sportscardspro.com',
  'pricecharting.com',
  'cardhedger.com',
  'mycardpost.com',
  'ultraball.com',
  'pwccmarketplace.com',
  'fanaticscollect.com',
  'psacard.com',
  'goldin.co',
  'alt.xyz',
  'courtyard.io',
  'comc.com',
  'tcgplayer.com',
  'myslabs.com',
]

export function listingUrlAllowed(url: string, platform: string): boolean {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return false
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false
  const host = parsed.hostname.toLowerCase()
  const isEbayHost = host === 'ebay.com' || host.endsWith('.ebay.com')
  if (isEbayHost) {
    return (host === 'ebay.com' || host === 'www.ebay.com' || host === 'm.ebay.com')
      && /^\/itm\/(?:[^/]+\/)?\d+/.test(parsed.pathname)
  }
  if (/130point/i.test(platform)) {
    return (host === '130point.com' || host.endsWith('.130point.com')) && parsed.pathname.length > 1
  }
  if (TRUSTED_COMP_HOSTS.some((allowed) => host === allowed || host.endsWith(`.${allowed}`))) {
    return parsed.pathname.length > 1
  }
  return host.includes('.') && parsed.pathname.length > 1
}

async function ebayToken(env: EbaySoldEnv): Promise<string | null> {
  if (!env.EBAY_CLIENT_ID || !env.EBAY_CLIENT_SECRET) return null
  try {
    const host = env.EBAY_ENV === 'production' ? 'https://api.ebay.com' : 'https://api.sandbox.ebay.com'
    const response = await fetch(`${host}/identity/v1/oauth2/token`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${btoa(`${env.EBAY_CLIENT_ID}:${env.EBAY_CLIENT_SECRET}`)}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials&scope=' + encodeURIComponent('https://api.ebay.com/oauth/api_scope'),
    })
    if (!response.ok) return null
    const data = (await response.json()) as { access_token?: string }
    return data.access_token ?? null
  } catch {
    return null
  }
}

async function insightsSales(query: string, env: EbaySoldEnv): Promise<SoldSale[] | null> {
  const token = await ebayToken(env)
  if (!token) return null
  try {
    const host = env.EBAY_ENV === 'production' ? 'https://api.ebay.com' : 'https://api.sandbox.ebay.com'
    const params = new URLSearchParams({ q: query, limit: '50' })
    const response = await fetch(`${host}/buy/marketplace_insights/v1_beta/item_sales/search?${params}`, {
      headers: { Authorization: `Bearer ${token}`, 'X-EBAY-C-MARKETPLACE-ID': 'EBAY_US' },
    })
    if (response.status !== 200) return null
    const data = (await response.json()) as {
      itemSales?: Array<{ title?: string; lastSoldPrice?: { value?: string }; lastSoldDate?: string; itemWebUrl?: string; image?: { imageUrl?: string } }>
    }
    return (data.itemSales ?? []).flatMap((item) => {
      const price = item.lastSoldPrice?.value ? Number(item.lastSoldPrice.value) : NaN
      if (!item.title || !Number.isFinite(price) || price <= 0 || !item.itemWebUrl) return []
      return [{ title: item.title, price, soldAt: item.lastSoldDate ?? null, url: item.itemWebUrl, platform: 'eBay', imageUrl: item.image?.imageUrl ?? null }]
    })
  } catch {
    return null
  }
}

async function xaiListingSales(query: string, grade: 'raw' | 'psa9' | 'psa10', env: EbaySoldEnv): Promise<SoldSale[]> {
  if (!env.XAI_API_KEY) return []
  try {
    const gradeHint = grade === 'raw' ? 'raw / ungraded (exclude PSA, BGS, SGC, CGC, TAG slabs)' : grade === 'psa10' ? 'PSA 10 graded' : 'PSA 9 graded'
    const result = await callGrok({
      apiKey: env.XAI_API_KEY,
      model: env.RESEARCH_MODEL || env.MODEL || 'grok-4.20-0309-non-reasoning',
      search: true,
      system: 'Search for up to 5 most recent individual completed/sold listings on eBay, 130point, SportsCardsPro, PriceCharting, CardHedger, MyCardPost, UltraBall, PWCC, Fanatics Collect, or Goldin for the exact trading card requested. Return JSON only: {"sales":[{"title":"...","price":1.5,"soldAt":"2026-12-19","url":"https://...","platform":"eBay","imageUrl":null}]}. Each entry must be one real individual completed sale with its exact sold price, date if shown, and URL (either the eBay item URL or the sold-history card page URL where that individual sale appears). Never return an estimated price, average, or price guide value as a sale. If no individual completed sales exist, return {"sales":[]}.',
      text: `Find up to 5 most recent individual sold listings (${gradeHint}) for: ${query}`,
      format: {
        name: 'sold_listings',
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
                required: ['title', 'price', 'soldAt', 'url', 'platform', 'imageUrl'],
                properties: {
                  title: { type: 'string' },
                  price: { type: 'number' },
                  soldAt: { type: ['string', 'null'] },
                  url: { type: 'string' },
                  platform: { type: 'string' },
                  imageUrl: { type: ['string', 'null'] },
                },
              },
            },
          },
        },
      },
    })
    const parsed = JSON.parse(extractJson(result.text) || '{}') as { sales?: SoldSale[] }
    return (parsed.sales ?? []).filter((sale) => sale.title && sale.url?.startsWith('http') && Number.isFinite(sale.price) && sale.price > 0).slice(0, 20)
  } catch {
    return []
  }
}

export function qualify(sales: SoldSale[], card: SoldCard, grade: 'raw' | 'psa9' | 'psa10'): SoldSale[] {
  const seen = new Set<string>()
  const kept = sales.filter((sale) => {
    if (!listingUrlAllowed(sale.url, sale.platform) || !saleMatchesCard(sale.title, card, grade)) return false
    const key = ebayItemKey(sale.url) ?? `${sale.url}|${sale.title.toLowerCase()}|${sale.price}|${sale.soldAt ?? ''}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  return sortRecentSales(kept).slice(0, RECENCY_CAP)
}

export async function fetchSoldSales(
  card: SoldCard,
  grade: 'raw' | 'psa9' | 'psa10',
  env: EbaySoldEnv,
): Promise<SoldSale[]> {
  const result = await lookupSoldSales(card, grade, env)
  return result.sales
}

export interface SoldLookupDebug {
  grade: 'raw' | 'psa9' | 'psa10'
  queries: string[]
  attempts: Array<{ query: string; returned: number; kept: number }>
  cached: boolean
  source: SoldSource
}

export async function lookupSoldSales(
  card: SoldCard,
  grade: 'raw' | 'psa9' | 'psa10',
  env: EbaySoldEnv,
  debug?: SoldLookupDebug,
): Promise<{ sales: SoldSale[]; source: SoldSource }> {
  const queries = soldQueryVariants(card, grade)
  const query = queries[0]!
  if (debug) {
    debug.grade = grade
    debug.queries = queries
  }
  const cacheKey = `sold:v6:${grade}:${query}`.toLowerCase()
  const cached = env.SLABORRAW_KV ? await env.SLABORRAW_KV.get(cacheKey) : null
  if (cached) {
    const parsed = JSON.parse(cached) as { sales: SoldSale[]; source: SoldSource }
    if (parsed.sales?.length) {
      if (debug) {
        debug.cached = true
        debug.source = parsed.source
      }
      return parsed
    }
  }

  const insights = await insightsSales(query, env)
  const insightMatches = insights ? qualify(insights, card, grade) : []
  if (insightMatches.length) {
    const found = { sales: insightMatches, source: 'ebay-insights' as const }
    if (env.SLABORRAW_KV) await env.SLABORRAW_KV.put(cacheKey, JSON.stringify(found), { expirationTtl: 60 * 60 * 6 })
    if (debug) debug.source = found.source
    return found
  }

  // Try the query variants together; keep only listings that match the exact card.
  const results = await Promise.all(queries.map((variant) => xaiListingSales(variant, grade, env)))
  const merged: SoldSale[] = []
  results.forEach((sales, index) => {
    if (debug) debug.attempts.push({ query: queries[index]!, returned: sales.length, kept: qualify(sales, card, grade).length })
    merged.push(...sales)
  })
  const listed = qualify(merged, card, grade)
  if (listed.length) {
    const found = { sales: listed, source: 'xai-listings' as const }
    if (env.SLABORRAW_KV) await env.SLABORRAW_KV.put(cacheKey, JSON.stringify(found), { expirationTtl: 60 * 60 * 6 })
    if (debug) debug.source = found.source
    return found
  }

  if (debug) debug.source = 'none'
  return { sales: [], source: 'none' }
}

export async function priceFromSoldSales(card: SoldCard, env: EbaySoldEnv) {
  const debug: SoldLookupDebug[] = (['raw', 'psa9', 'psa10'] as const).map((grade) => ({ grade, queries: [], attempts: [], cached: false, source: 'none' as SoldSource }))
  const [rawLookup, psa9Lookup, psa10Lookup] = await Promise.all([
    lookupSoldSales(card, 'raw', env, debug[0]),
    lookupSoldSales(card, 'psa9', env, debug[1]),
    lookupSoldSales(card, 'psa10', env, debug[2]),
  ])
  const rawSales = rawLookup.sales
  const raw = compFromSales(rawSales)
  const psa9 = compFromSales(psa9Lookup.sales)
  const psa10 = compFromSales(psa10Lookup.sales)
  return {
    raw,
    psa9,
    psa10,
    confidence: raw.saleCount >= 2 ? 'high' as const : raw.saleCount === 1 ? 'medium' as const : 'low' as const,
    sourceUrls: [...rawSales, ...psa9Lookup.sales, ...psa10Lookup.sales].map((sale) => sale.url).filter(Boolean).slice(0, 12),
    marketNotes: raw.saleCount ? [`Sold source: ${rawLookup.source}`] : ['No sales found'],
    sales: rawSales,
    source: rawLookup.source,
    debug,
  }
}
