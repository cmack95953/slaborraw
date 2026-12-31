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
  const label = [officialParallel || 'Base', printRun].filter(Boolean).join(' ')
  return { label, officialParallel, printRun, subsetInsert }
}

const CHROME_FOOTBALL: SetParallel[] = [
  parallel(null),
  parallel('Refractor'),
  parallel('Prism Refractor'),
  parallel('X-Fractor'),
  parallel('RayWave Refractor'),
  parallel('Blue RayWave', '/150'),
  parallel('Speckle Refractor'),
  parallel('Mini-Diamond Refractor'),
  parallel('Sepia Refractor'),
  parallel('Pink Refractor'),
  parallel('Purple Refractor', '/299'),
  parallel('Aqua Refractor', '/199'),
  parallel('Blue Refractor', '/150'),
  parallel('Green Refractor', '/99'),
  parallel('Gold Refractor', '/50'),
  parallel('Orange Refractor', '/25'),
  parallel('Red Refractor', '/5'),
  parallel('SuperFractor', '1/1'),
  parallel('Image Variation'),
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
  return `parallels:${[query.year, query.manufacturer, query.setName, query.sport].map((part) => (part ?? '').trim().toLowerCase()).join('|')}`
}
