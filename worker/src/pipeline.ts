import { fetchSoldSales, type EbaySoldEnv, type SoldCard } from './soldComps'
import { hedgeComps, searchHedgeCatalog, type CardHedgeEnv } from './cardHedge'
import { openHedgeBudget, type HedgeLimitEnv } from './hedgeLimit'
import { salesInWindow, averageSales, MIN_COMP_SALES } from './opportunityDeals'

/**
 * Held-grade price lookup for cloud history refresh.
 * Old xAI vision scanner identification was removed in favor of Card Hedge (scanHedge.ts).
 */
export interface HeldPriceEnv extends EbaySoldEnv, CardHedgeEnv, HedgeLimitEnv {}

export function heldGradeLabel(id: { slabbed?: boolean; grader?: string | null; grade?: string | null }): string {
  if (!id.slabbed) return 'Raw'
  const grader = id.grader && id.grader !== 'other' ? id.grader : 'PSA'
  const grade = (id.grade ?? '').replace(/\.0$/, '')
  return grade ? `${grader} ${grade}` : 'Raw'
}

const UNAVAILABLE_COMP = {
  average: null,
  saleCount: 0,
  sourceTag: 'exact' as const,
  estimationMethod: 'No sales found',
}

export async function fetchHeldPrice(
  env: HeldPriceEnv,
  card: SoldCard & { hedgeCardId?: string | null },
  gradeLabel: string,
) {
  if (env.CARDHEDGER_API_KEY) {
    try {
      const budget = await openHedgeBudget(env, 'scan')
      let cardId = card.hedgeCardId ?? null
      if (!cardId && budget.take(false)) {
        const q = [card.year, card.setName, card.playerOrPokemon, card.officialParallel, card.cardNumber].filter(Boolean).join(' ')
        const cat = card.sportOrCategory && card.sportOrCategory !== 'Other' ? card.sportOrCategory : undefined
        const search = await searchHedgeCatalog(env, q, cat, 5)
        if (search.rateLimited) budget.block(search.retryAfter)
        else cardId = search.data?.cards?.[0]?.card_id ?? null
      }
      if (cardId && budget.take(false)) {
        const res = await hedgeComps(env, cardId, gradeLabel || 'Raw')
        if (res.rateLimited) budget.block(res.retryAfter)
        await budget.save()
        if (res.ok) {
          const valid = salesInWindow(res.sales)
          const average = valid.length >= MIN_COMP_SALES ? averageSales(valid) : null
          return {
            comp: {
              average,
              saleCount: valid.length >= MIN_COMP_SALES ? valid.length : 0,
              sourceTag: 'exact' as const,
              estimationMethod: average == null ? 'No sales found' : null,
            },
            urls: valid.map((s) => s.url).filter(Boolean),
            notes: average == null ? ['No sales found'] : ['Sold source: Card Hedge'],
            citations: [] as string[],
            ms: 0,
            unavailable: average == null,
          }
        }
      } else {
        await budget.save()
      }
    } catch {
      // Fall through to soldComps fallback.
    }
  }

  const grade = /psa\s*10/i.test(gradeLabel) ? 'psa10' : /psa\s*9/i.test(gradeLabel) ? 'psa9' : 'raw'
  try {
    const sales = await fetchSoldSales(card, grade, env)
    const prices = sales.map((sale) => sale.price)
    const average = prices.length >= MIN_COMP_SALES ? Math.round((prices.reduce((sum, price) => sum + price, 0) / prices.length) * 100) / 100 : null
    return {
      comp: {
        average,
        saleCount: average == null ? 0 : prices.length,
        sourceTag: 'exact' as const,
        estimationMethod: average == null ? 'No sales found' : null,
      },
      urls: sales.map((sale) => sale.url).filter(Boolean),
      notes: average == null ? ['No sales found'] : [],
      citations: [] as string[],
      ms: 0,
      unavailable: average == null,
    }
  } catch {
    return { comp: UNAVAILABLE_COMP, urls: [], notes: [], citations: [], ms: 0, unavailable: true }
  }
}
