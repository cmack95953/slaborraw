import { callGrok, extractJson } from './xai'
import { catalogParallels, genericParallels, mergeParallels, parallelCacheKey, type ParallelQuery, type SetParallel } from './parallelCatalog'
import { extractChecklistUrls, parseChecklistVariants, parseHtmlParallels, parseOddsParallels } from './checklistParse'
import { extractPdfText } from './pdfText'
import { extractXlsxText } from './xlsxText'

export type { ParallelQuery, SetParallel }

export interface ParallelLookup {
  parallels: SetParallel[]
  source: string
}

interface ParallelEnv {
  SLABORRAW_KV?: {
    get(key: string): Promise<string | null>
    put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>
  }
  XAI_API_KEY?: string
  RESEARCH_MODEL?: string
  MODEL?: string
}

const BROWSER_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'

function setLabel(query: ParallelQuery): string {
  return [query.year, query.manufacturer, query.setName, query.sport].filter(Boolean).join(' ')
}

function knownOfficialUrls(query: ParallelQuery): string[] {
  const hay = setLabel(query).toLowerCase()
  if (hay.includes('2026') && hay.includes('topps') && hay.includes('chrome') && (hay.includes('football') || query.sport?.toLowerCase() === 'football')) {
    return [
      'https://cdn.shopify.com/s/files/1/0662/9749/5709/files/CheckList_26TCFB.pdf',
      'https://launches.topps.com/en-US/launch/2026-topps-chrome-football-hobby-box',
      'https://www.topps.com/pages/odds',
      'https://xcdn.checklistinsider.com/public/2026/11/2026-Topps-Chrome-Football-Checklist-Downloads-Odds-Checklist-Insider.pdf',
    ]
  }
  if ((query.manufacturer || '').toLowerCase().includes('panini')) return ['https://www.paniniamerica.net/checklist.html']
  if ((query.manufacturer || '').toLowerCase().includes('topps')) {
    return ['https://www.topps.com/pages/checklists', 'https://www.topps.com/pages/odds']
  }
  return []
}

function sourceLabel(urls: string[]): string {
  const hay = urls.join(' ').toLowerCase()
  if (hay.includes('panini')) return 'Panini checklist'
  if (hay.includes('topps') || hay.includes('shopify.com')) return 'Topps checklist'
  if (hay.includes('beckett')) return 'Beckett checklist'
  if (hay.includes('cardboardconnection')) return 'Cardboard Connection checklist'
  return urls.length ? 'Published checklist' : 'Catalog'
}

async function fetchBytes(url: string): Promise<{ url: string; type: string; bytes: ArrayBuffer } | null> {
  try {
    const response = await fetch(url, { headers: { 'User-Agent': BROWSER_UA, Accept: '*/*' } })
    if (!response.ok) return null
    return { url, type: response.headers.get('content-type') || '', bytes: await response.arrayBuffer() }
  } catch {
    return null
  }
}

async function textFromDownload(file: { url: string; type: string; bytes: ArrayBuffer }): Promise<string> {
  const name = `${file.url} ${file.type}`.toLowerCase()
  if (name.includes('pdf') || file.type.includes('pdf')) return extractPdfText(file.bytes)
  if (name.includes('sheet') || name.includes('xlsx') || name.includes('excel')) return extractXlsxText(file.bytes)
  const text = new TextDecoder().decode(file.bytes)
  if (name.includes('csv') || file.type.includes('csv')) return text
  return text
}

function parseDownloaded(text: string, _url: string): SetParallel[] {
  if (/odds|1:\d/.test(text) && /refractor|leather|parallel/i.test(text)) return parseOddsParallels(text)
  if (/<html|<li|<br/i.test(text)) return parseHtmlParallels(text)
  const variants = parseChecklistVariants(text)
  const odds = parseOddsParallels(text)
  return mergeParallels(odds, variants)
}

async function locateChecklistUrls(query: ParallelQuery, env: ParallelEnv): Promise<string[]> {
  if (!env.XAI_API_KEY) return []
  try {
    const result = await callGrok({
      apiKey: env.XAI_API_KEY,
      model: env.RESEARCH_MODEL || env.MODEL || 'grok-4.20-0309-non-reasoning',
      search: true,
      system: 'Find official checklist download URLs only. Return JSON only: {"urls":["https://..."]}. Prefer manufacturer PDF, XLSX, or CSV files from Topps or Panini, then Beckett and Cardboard Connection pages. Do not invent URLs or parallel names.',
      text: `Locate the official checklist file or checklist page for "${setLabel(query)}". Include a downloadable PDF, XLSX, or CSV when one exists.`,
      format: {
        name: 'checklist_urls',
        schema: {
          type: 'object',
          additionalProperties: false,
          required: ['urls'],
          properties: { urls: { type: 'array', items: { type: 'string' } } },
        },
      },
    })
    const parsed = JSON.parse(extractJson(result.text) || '{}') as { urls?: string[] }
    return [...(parsed.urls ?? []), ...result.citations].filter((url) => /^https?:\/\//i.test(url)).slice(0, 8)
  } catch {
    return []
  }
}

async function fillGapsFromPages(query: ParallelQuery, pages: string[], env: ParallelEnv): Promise<SetParallel[]> {
  if (!env.XAI_API_KEY || !pages.length) return []
  try {
    const result = await callGrok({
      apiKey: env.XAI_API_KEY,
      model: env.RESEARCH_MODEL || env.MODEL || 'grok-4.20-0309-non-reasoning',
      search: true,
      system: 'Copy parallel and variant names that appear on the provided checklist pages. Return JSON only: {"parallels":[{"label":"Blue Refractor /150","officialParallel":"Blue Refractor","printRun":"/150","subsetInsert":null}]}. Do not invent parallels that are not published on those pages.',
      text: `From these pages only, list every published parallel, insert, variation, and autograph for "${setLabel(query)}":\n${pages.join('\n')}`,
      format: {
        name: 'checklist_gap_fill',
        schema: {
          type: 'object',
          additionalProperties: false,
          required: ['parallels'],
          properties: {
            parallels: {
              type: 'array',
              items: {
                type: 'object',
                additionalProperties: false,
                required: ['label', 'officialParallel', 'printRun', 'subsetInsert'],
                properties: {
                  label: { type: 'string' },
                  officialParallel: { type: ['string', 'null'] },
                  printRun: { type: ['string', 'null'] },
                  subsetInsert: { type: ['string', 'null'] },
                },
              },
            },
          },
        },
      },
    })
    const parsed = JSON.parse(extractJson(result.text) || '{}') as { parallels?: SetParallel[] }
    return (parsed.parallels ?? []).filter((item) => item?.label).slice(0, 400)
  } catch {
    return []
  }
}

export async function lookupSetParallels(query: ParallelQuery, env: ParallelEnv): Promise<SetParallel[]> {
  return (await lookupSetParallelDetails(query, env)).parallels
}

export async function lookupSetParallelDetails(query: ParallelQuery, env: ParallelEnv): Promise<ParallelLookup> {
  const key = parallelCacheKey(query)
  const cached = env.SLABORRAW_KV ? await env.SLABORRAW_KV.get(key) : null
  if (cached) {
    const parsed = JSON.parse(cached) as ParallelLookup | SetParallel[]
    if (Array.isArray(parsed) && parsed.length) return { parallels: parsed, source: 'Cached checklist' }
    if (!Array.isArray(parsed) && parsed.parallels?.length) return parsed
  }

  const catalog = catalogParallels(query) ?? []
  const queue = [...knownOfficialUrls(query)]
  const seen = new Set<string>()
  const used: string[] = []
  let parsed: SetParallel[] = []

  const visit = async (url: string, depth: number) => {
    if (seen.has(url) || depth > 2) return
    seen.add(url)
    const file = await fetchBytes(url)
    if (!file) return
    used.push(url)
    const text = await textFromDownload(file)
    parsed = mergeParallels(parsed, parseDownloaded(text, url))
    if (depth < 2 && /html|text\/plain/.test(file.type + url) && !/\.(pdf|xlsx|csv)(\?|$)/i.test(url)) {
      for (const next of extractChecklistUrls(text, url).slice(0, 6)) queue.push(next)
    }
  }

  for (const url of queue) await visit(url, 0)

  const hasPrintedParallels = parsed.some((item) => Boolean(item.officialParallel))
  if (!hasPrintedParallels || parsed.length < 12) {
    const located = await locateChecklistUrls(query, env)
    for (const url of located) {
      queue.push(url)
      await visit(url, 0)
    }
    for (const url of queue) await visit(url, 1)
  }

  if (!parsed.some((item) => Boolean(item.officialParallel)) || parsed.length < 12) {
    const beckett = `https://www.beckett.com/search/?term=${encodeURIComponent(setLabel(query))}`
    const cardboard = `https://www.cardboardconnection.com/?s=${encodeURIComponent(setLabel(query))}`
    await visit(beckett, 1)
    await visit(cardboard, 1)
  }

  let source = sourceLabel(used)
  if (!parsed.some((item) => Boolean(item.officialParallel)) || parsed.length < 12) {
    const filled = await fillGapsFromPages(query, used.length ? used : knownOfficialUrls(query), env)
    if (filled.length) {
      parsed = mergeParallels(parsed, filled)
      source = `${source}; gaps filled from published pages`
    }
  }

  const merged = mergeParallels(parsed, catalog)
  const result = merged.length ? merged : genericParallels()
  const payload: ParallelLookup = { parallels: result, source: merged.length ? source : 'Catalog' }
  console.log('set parallels', setLabel(query), payload.source, payload.parallels.length)
  if (env.SLABORRAW_KV && result.length) {
    await env.SLABORRAW_KV.put(key, JSON.stringify(payload), { expirationTtl: 60 * 60 * 24 * 30 })
  }
  return payload
}
