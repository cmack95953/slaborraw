const ALIASES: Array<{ pattern: RegExp; canonical: string }> = [
  { pattern: /\bblue\s+ray\s*wave(?:\s+refractor)?\b/i, canonical: 'Blue RayWave' },
  { pattern: /\bray\s*wave\s+blue(?:\s+refractor)?\b/i, canonical: 'Blue RayWave' },
  { pattern: /\bblue\s+wave(?:\s+refractor)?\b/i, canonical: 'Blue RayWave' },
  { pattern: /\bgreen\s+ray\s*wave(?:\s+refractor)?\b/i, canonical: 'Green RayWave' },
  { pattern: /\bray\s*wave\s+green(?:\s+refractor)?\b/i, canonical: 'Green RayWave' },
  { pattern: /\bpurple\s+ray\s*wave(?:\s+refractor)?\b/i, canonical: 'Purple RayWave' },
  { pattern: /\bgold\s+ray\s*wave(?:\s+refractor)?\b/i, canonical: 'Gold RayWave' },
  { pattern: /\borange\s+ray\s*wave(?:\s+refractor)?\b/i, canonical: 'Orange RayWave' },
  { pattern: /\bblack\s+ray\s*wave(?:\s+refractor)?\b/i, canonical: 'Black RayWave' },
  { pattern: /\bred\s+ray\s*wave(?:\s+refractor)?\b/i, canonical: 'Red RayWave' },
  { pattern: /\bray\s*wave(?:\s+refractor)?\b/i, canonical: 'RayWave' },
]

export function normalizePrintRun(printRun: string | null | undefined): string | null {
  const raw = (printRun ?? '').trim()
  if (!raw) return null
  if (/^1\s*\/\s*1$/.test(raw) || raw === '1/1') return '1/1'
  const denom = raw.replace(/^#/, '').replace(/^\//, '').replace(/^.*\//, '').trim()
  return denom ? `/${denom}` : null
}

export function hobbyParallel(parallel: string | null | undefined): string | null {
  const raw = (parallel ?? '').trim()
  if (!raw || /^base$/i.test(raw)) return null
  for (const alias of ALIASES) {
    if (alias.pattern.test(raw)) return alias.canonical
  }
  return raw.replace(/\s+refractor$/i, '').trim() || raw
}

export function parallelKey(parallel: string | null | undefined): string {
  return (hobbyParallel(parallel) ?? '')
    .toLowerCase()
    .replace(/refractor/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

export function titleParallelKey(title: string): string {
  const hobby = hobbyParallel(title)
  if (hobby) return parallelKey(hobby)
  return title.toLowerCase().replace(/refractor/g, '').replace(/[^a-z0-9]+/g, ' ').trim()
}
