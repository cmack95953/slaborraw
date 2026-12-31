import { callGrok, extractJson } from './xai'
import { catalogParallels, genericParallels, parallelCacheKey, type ParallelQuery, type SetParallel } from './parallelCatalog'

export type { ParallelQuery, SetParallel }

interface ParallelEnv {
  SLABORRAW_KV?: {
    get(key: string): Promise<string | null>
    put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>
  }
  XAI_API_KEY?: string
  RESEARCH_MODEL?: string
  MODEL?: string
}

export async function lookupSetParallels(query: ParallelQuery, env: ParallelEnv): Promise<SetParallel[]> {
  const key = parallelCacheKey(query)
  const cached = env.SLABORRAW_KV ? await env.SLABORRAW_KV.get(key) : null
  if (cached) {
    const parsed = JSON.parse(cached) as SetParallel[]
    if (parsed.length) return parsed
  }
  const catalog = catalogParallels(query)
  if (catalog?.length) {
    if (env.SLABORRAW_KV) await env.SLABORRAW_KV.put(key, JSON.stringify(catalog), { expirationTtl: 60 * 60 * 24 * 30 })
    return catalog
  }
  if (env.XAI_API_KEY) {
    const searched = await searchParallels(query, env)
    if (searched.length) {
      if (env.SLABORRAW_KV) await env.SLABORRAW_KV.put(key, JSON.stringify(searched), { expirationTtl: 60 * 60 * 24 * 30 })
      return searched
    }
  }
  return genericParallels()
}

async function searchParallels(query: ParallelQuery, env: ParallelEnv): Promise<SetParallel[]> {
  if (!env.XAI_API_KEY) return []
  try {
    const result = await callGrok({
      apiKey: env.XAI_API_KEY,
      model: env.RESEARCH_MODEL || env.MODEL || 'grok-4.20-0309-non-reasoning',
      search: true,
      system: 'List the official parallels for this trading card set from a live checklist. Return JSON only: {"parallels":[{"label":"Blue RayWave /150","officialParallel":"Blue RayWave","printRun":"/150","subsetInsert":null}]}. Include Base, Refractor, color parallels, and print runs. Do not invent parallels.',
      text: `Year: ${query.year || 'unknown'}\nManufacturer: ${query.manufacturer || 'unknown'}\nSet: ${query.setName || 'unknown'}\nSport: ${query.sport || 'unknown'}`,
      format: {
        name: 'set_parallels',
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
    return (parsed.parallels ?? []).filter((item) => item?.label).slice(0, 40)
  } catch {
    return []
  }
}
