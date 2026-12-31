import type { SetParallel } from './parallelCatalog'

const COLOR_RUNS: Record<string, string> = {
  yellow: '/275',
  pink: '/250',
  lavender: '/299',
  aqua: '/199',
  blue: '/150',
  green: '/99',
  purple: '/75',
  gold: '/50',
  white: '/30',
  orange: '/25',
  black: '/10',
  red: '/5',
}

const SKIP_HEADER = /^(base|insert|autograph|relic|rookie|checklists provided|product at the time|vary\.?|card|hobby|jumbo)$/i

function titleCase(value: string): string {
  return value
    .toLowerCase()
    .replace(/\b([a-z])/g, (ch) => ch.toUpperCase())
    .replace(/\bX-Fractor\b/g, 'X-Fractor')
    .replace(/\bRay Wave\b/g, 'RayWave')
    .replace(/\bRaywave\b/g, 'RayWave')
    .replace(/\bSuperfractor\b/g, 'SuperFractor')
    .replace(/\bFrozenfractor\b/g, 'FrozenFractor')
    .replace(/\bLogofractor\b/g, 'Logofractor')
}

function printRunFromName(name: string, explicit?: string | null): string | null {
  if (explicit) {
    const run = explicit.replace(/\s+/g, '')
    if (run === '1/1' || run === '5/0') return run === '5/0' ? '/5' : '1/1'
    return run.startsWith('/') ? run : `/${run.replace(/^\//, '')}`
  }
  if (/\bsuperfractor\b/i.test(name)) return '1/1'
  if (/\bfrozenfractor\b/i.test(name)) return '/5'
  if (/\btie dye\b/i.test(name)) return '/2'
  const color = name.toLowerCase().match(/\b(yellow|pink|lavender|aqua|blue|green|purple|gold|white|orange|black|red)\b/)
  if (color && /\b(refractor|leather|raywave|ray wave|x-fractor|lava|wave|pulsar|geometric|logofractor)\b/i.test(name)) {
    return COLOR_RUNS[color[1]!] ?? null
  }
  return null
}

function parallelItem(officialParallel: string | null, printRun: string | null, subsetInsert: string | null): SetParallel {
  const label = [subsetInsert, officialParallel || (subsetInsert ? null : 'Base'), printRun].filter(Boolean).join(' ')
  return {
    label: label || 'Base',
    officialParallel,
    printRun,
    subsetInsert,
  }
}

function cleanParallelName(raw: string): string {
  return titleCase(
    raw
      .replace(/\([^)]*exclusive[^)]*\)/gi, '')
      .replace(/\bfootball leather\b/gi, 'Football Leather')
      .replace(/\s+refractor$/i, ' Refractor')
      .replace(/\bx-fractor refractor\b/gi, 'X-Fractor')
      .replace(/\bray wave\b/gi, 'RayWave')
      .replace(/\s+/g, ' ')
      .trim(),
  )
}

export function parseOddsParallels(text: string): SetParallel[] {
  const parallels: SetParallel[] = [parallelItem(null, null, null)]
  for (const line of text.split(/\r?\n/)) {
    const odds = line.match(/^([A-Z0-9][A-Z0-9 ,/'&.-]+?)\s{2,}(?:\d|1:|-)/)
    const listed = line.match(/^\s*[-*]?\s*([A-Za-z0-9][A-Za-z0-9 /'&.-]*(?:refractor|fractor|leather|variation|autograph|wave|pulsar|lava|prism|superfractor|frozenfractor|logofractor)[A-Za-z0-9 /'&.-]*)(?:\s*[-–]\s*(\/?\d+(?:\/\d+)?|1\/1))?\s*$/i)
    const raw = odds?.[1] ?? listed?.[1]
    if (!raw) continue
    if (!odds && !/refractor|fractor|leather|variation|autograph|wave|pulsar|lava|prism|superfractor|frozenfractor|logofractor|\/\d|1\/1/i.test(raw)) continue
    const explicit = listed?.[2] ?? raw.match(/\/\d+|1\/1/)?.[0] ?? null
    let name = raw.replace(/\/\d+|1\/1/g, '').trim()
    if (!name || SKIP_HEADER.test(name) || /provided by topps|odds may vary/i.test(name)) continue
    let subsetInsert: string | null = null
    let parallelName = name
    const base = name.match(/^BASE CARDS\s+(.+)$/i) || name.match(/^ROOKIE\s+(.+)$/i)
    if (base) parallelName = base[1]!
    else if (/^(BASE CARDS|ROOKIE)$/i.test(name)) continue
    else {
      const insert = name.match(/^(.+?)\s+(REFRACTOR|X-FRACTOR|RAYWAVE|RAY WAVE|SUPERFRACTOR|VARIATION|AUTOGRAPHS?|LEATHER.*)$/i)
      if (insert && !/^BASE /i.test(name)) {
        subsetInsert = titleCase(insert[1]!)
        parallelName = name.slice(insert[1]!.length).trim() || 'Base'
      } else if (!/refractor|fractor|leather|variation|auto|wave|pulsar|lava|geometric|logo|prism|mercury|burst|superfractor/i.test(name)) {
        subsetInsert = titleCase(name)
        parallelName = 'Base'
      }
    }
    if (/^BASE CARDS$/i.test(parallelName) || /^ROOKIE$/i.test(parallelName)) continue
    const official = /^base$/i.test(parallelName) ? null : cleanParallelName(parallelName)
    if (official && /leather (blue|green|purple|gold|white|orange|black|red)$/i.test(official)) {
      parallels.push(parallelItem(`${official} Refractor`, printRunFromName(official, explicit), subsetInsert))
      continue
    }
    parallels.push(parallelItem(official, printRunFromName(parallelName, explicit), subsetInsert))
  }
  return dedupe(parallels)
}

export function parseChecklistVariants(text: string): SetParallel[] {
  const variants: SetParallel[] = [parallelItem(null, null, null)]
  const lines = text.split(/\r?\n/).map((line) => line.trim())
  for (let index = 0; index < lines.length; index += 1) {
    const header = lines[index] ?? ''
    if (!header || header.length > 60) continue
    if (!/^[A-Z0-9][A-Z0-9 /&'.-]+$/.test(header)) continue
    if (SKIP_HEADER.test(header) || /^base cards$/i.test(header) || /checklists provided|intended configuration|actual contents/i.test(header)) continue
    if (/^\d/.test(header) || /^[A-Z0-9]{1,6}-\d/.test(header) || /^[A-Z]{1,5}-\d/.test(header)) continue
    if (/^[A-Z]{1,6}-\d/.test(header) || /^[A-Z0-9]+-[A-Z0-9]+$/.test(header) && /\d/.test(header)) continue
    const next = lines.slice(index + 1).find(Boolean) ?? ''
    const nextIsCard = /^\d/.test(next) || /^[A-Z0-9]+-[A-Z0-9]+$/.test(next)
    const looksLikeSubset = /VARIATION|AUTOGRAPH|RELIC|INSERT|REFRACTOR|ETCH|IMAGE|CAMO|LIGHTBOARD/i.test(header) || nextIsCard
    if (looksLikeSubset) variants.push(parallelItem(null, null, titleCase(header)))
  }
  return dedupe(variants)
}

export function parseChecklistCards(text: string): Array<{ cardNumber: string; playerOrPokemon: string }> {
  const cards: Array<{ cardNumber: string; playerOrPokemon: string }> = []
  const seen = new Set<string>()
  for (const line of text.split(/\r?\n/)) {
    const match = line.trim().match(/^([A-Z0-9]+(?:-[A-Z0-9]+)?)\s+([A-Z][A-Za-z.'’-]+(?:\s+[A-Z][A-Za-z.'’-]+){0,4})\b/)
    if (!match) continue
    const cardNumber = match[1]!
    const playerOrPokemon = match[2]!.replace(/\s+(Arizona|Atlanta|Baltimore|Buffalo|Carolina|Chicago|Cincinnati|Cleveland|Dallas|Denver|Detroit|Green Bay|Houston|Indianapolis|Jacksonville|Kansas City|Las Vegas|Los Angeles|Miami|Minnesota|New England|New Orleans|New York|Philadelphia|Pittsburgh|San Francisco|Seattle|Tampa Bay|Tennessee|Washington).*$/i, '').trim()
    if (!playerOrPokemon || seen.has(cardNumber)) continue
    seen.add(cardNumber)
    cards.push({ cardNumber, playerOrPokemon })
  }
  return cards
}

export function parseHtmlParallels(html: string): SetParallel[] {
  const text = html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|li|h\d|div|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ')
  return parseOddsParallels(text)
}

export function extractChecklistUrls(html: string, baseUrl: string): string[] {
  const urls = new Set<string>()
  for (const match of html.matchAll(/https?:\/\/[^"'\\\s>]+\.(?:pdf|xlsx|xls|csv)/gi)) urls.add(match[0]!.replace(/&amp;/g, '&'))
  for (const match of html.matchAll(/href=["']([^"']+\.(?:pdf|xlsx|xls|csv))["']/gi)) {
    try {
      urls.add(new URL(match[1]!, baseUrl).toString())
    } catch {
      // ignore bad urls
    }
  }
  return [...urls]
}

function dedupe(list: SetParallel[]): SetParallel[] {
  const seen = new Set<string>()
  const merged: SetParallel[] = []
  for (const item of list) {
    const key = `${(item.subsetInsert || '').toLowerCase()}|${(item.officialParallel || 'Base').toLowerCase()}|${item.printRun || ''}`
    if (seen.has(key)) continue
    seen.add(key)
    merged.push(item)
  }
  return merged
}
