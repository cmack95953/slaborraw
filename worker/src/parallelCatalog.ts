export interface SetParallel {
  label: string
  officialParallel: string | null
  printRun: string | null
  subsetInsert: string | null
}

export interface ParallelQuery {
  year?: string
  manufacturer?: string
  setName?: string
  sport?: string
}

function parallel(officialParallel: string | null, printRun: string | null = null, subsetInsert: string | null = null): SetParallel {
  const label = [subsetInsert, officialParallel || (subsetInsert ? null : 'Base'), printRun].filter(Boolean).join(' ')
  return { label: label || 'Base', officialParallel, printRun, subsetInsert }
}

const CHROME_FOOTBALL: SetParallel[] = [
  parallel(null),
  parallel('Refractor'),
  parallel('Prism Refractor'),
  parallel('X-Fractor'),
  parallel('RayWave Refractor'),
  parallel('Football Leather Refractor'),
  parallel('Geometric Refractor'),
  parallel('Wave Refractor'),
  parallel('Pulsar Refractor'),
  parallel('Neon Burst Refractor'),
  parallel('Topps Logofractor'),
  parallel('Molten Mercury'),
  parallel('Red White and Blue Refractor'),
  parallel('Pink Refractor', '/250'),
  parallel('Yellow Refractor', '/275'),
  parallel('Aqua Refractor', '/199'),
  parallel('Aqua Lava Refractor', '/199'),
  parallel('Blue Refractor', '/150'),
  parallel('Blue Lava Refractor', '/150'),
  parallel('Blue RayWave Refractor', '/150'),
  parallel('Blue Wave Refractor', '/150'),
  parallel('Blue X-Fractor', '/150'),
  parallel('Football Leather Blue Refractor', '/150'),
  parallel('Green Refractor', '/99'),
  parallel('Green Lava Refractor', '/99'),
  parallel('Green RayWave Refractor', '/99'),
  parallel('Green Wave Refractor', '/99'),
  parallel('Green X-Fractor', '/99'),
  parallel('Green Pulsar Refractor', '/99'),
  parallel('Football Leather Green Refractor', '/99'),
  parallel('Purple Refractor', '/75'),
  parallel('Purple Lava Refractor', '/75'),
  parallel('Purple RayWave Refractor', '/75'),
  parallel('Purple Wave Refractor', '/75'),
  parallel('Purple X-Fractor', '/75'),
  parallel('Purple Pulsar Refractor', '/75'),
  parallel('Football Leather Purple Refractor', '/75'),
  parallel('Gold Refractor', '/50'),
  parallel('Gold Lava Refractor', '/50'),
  parallel('Gold RayWave Refractor', '/50'),
  parallel('Gold Wave Refractor', '/50'),
  parallel('Gold X-Fractor', '/50'),
  parallel('Gold Pulsar Refractor', '/50'),
  parallel('Football Leather Gold Refractor', '/50'),
  parallel('White Refractor', '/30'),
  parallel('White Lava Refractor', '/30'),
  parallel('White RayWave Refractor', '/30'),
  parallel('White Wave Refractor', '/30'),
  parallel('White X-Fractor', '/30'),
  parallel('White Pulsar Refractor', '/30'),
  parallel('Football Leather White Refractor', '/30'),
  parallel('Orange Refractor', '/25'),
  parallel('Orange Lava Refractor', '/25'),
  parallel('Orange RayWave Refractor', '/25'),
  parallel('Orange Wave Refractor', '/25'),
  parallel('Orange X-Fractor', '/25'),
  parallel('Orange Pulsar Refractor', '/25'),
  parallel('Football Leather Orange Refractor', '/25'),
  parallel('Black Refractor', '/10'),
  parallel('Black Lava Refractor', '/10'),
  parallel('Black RayWave Refractor', '/10'),
  parallel('Black Wave Refractor', '/10'),
  parallel('Black X-Fractor', '/10'),
  parallel('Football Leather Black Refractor', '/10'),
  parallel('Red Refractor', '/5'),
  parallel('Red Lava Refractor', '/5'),
  parallel('Red RayWave Refractor', '/5'),
  parallel('Red Wave Refractor', '/5'),
  parallel('Red X-Fractor', '/5'),
  parallel('Football Leather Red Refractor', '/5'),
  parallel('FrozenFractor', '/5'),
  parallel('SuperFractor', '1/1'),
  parallel('Image Variation'),
  parallel('Lightboard Logo Variation'),
  parallel('Team Camo Variation'),
  parallel('Chrome Etch Variation'),
  parallel(null, null, 'Helix'),
  parallel(null, null, 'Kaiju'),
  parallel(null, null, 'Ultra Violet'),
  parallel(null, null, 'Base Variation Autographs'),
  parallel(null, null, 'Rookie Variation Autographs'),
]

const GENERIC: SetParallel[] = [
  parallel(null),
  parallel('Refractor'),
  parallel('Holo'),
  parallel('Silver'),
  parallel('Blue', '/150'),
  parallel('Green', '/99'),
  parallel('Gold', '/50'),
  parallel('Orange', '/25'),
  parallel('Red', '/5'),
  parallel('SuperFractor', '1/1'),
]

function haystack(query: ParallelQuery): string {
  return [query.year, query.manufacturer, query.setName, query.sport].filter(Boolean).join(' ').toLowerCase()
}

export function catalogParallels(query: ParallelQuery): SetParallel[] | null {
  const hay = haystack(query)
  if (hay.includes('topps') && hay.includes('chrome') && (hay.includes('football') || query.sport?.toLowerCase() === 'football')) {
    return CHROME_FOOTBALL
  }
  return null
}

export function genericParallels(): SetParallel[] {
  return GENERIC
}

export function parallelCacheKey(query: ParallelQuery): string {
  return `parallels:v3:${[query.year, query.manufacturer, query.setName, query.sport].map((part) => (part ?? '').trim().toLowerCase()).join('|')}`
}

export function mergeParallels(...lists: Array<SetParallel[] | null | undefined>): SetParallel[] {
  const seen = new Set<string>()
  const merged: SetParallel[] = []
  for (const list of lists) {
    for (const item of list ?? []) {
      const key = `${(item.subsetInsert || '').toLowerCase()}|${(item.officialParallel || 'Base').toLowerCase()}|${item.printRun || ''}`
      if (seen.has(key)) continue
      seen.add(key)
      merged.push(item)
    }
  }
  return merged
}
