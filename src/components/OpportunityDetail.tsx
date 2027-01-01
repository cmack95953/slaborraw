import { ExternalLink } from 'lucide-react'
import type { OpportunityDeal } from '../../worker/src/opportunityDeals'
import { CardImage } from './CardImage'
import { Sheet } from './Sheet'

export function OpportunityDetail({ deal, onClose }: { deal: OpportunityDeal | null; onClose: () => void }) {
  return (
    <Sheet open={Boolean(deal)} title={deal?.player || 'Deal'} onClose={onClose}>
      {deal ? (
        <div className="space-y-4">
          <div className="flex gap-3">
            <div className="h-28 w-20 overflow-hidden rounded-2xl bg-[#0f172a]">
              <CardImage src={deal.imageUrl} alt={deal.title} />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white">{deal.cardLabel}</p>
              <p className="mt-1 text-xs text-slate-400">{deal.gradeLabel} · {deal.format === 'auction' ? 'Auction' : 'Buy It Now'}</p>
              <p className="mt-2 text-lg font-semibold text-white">${deal.total.toFixed(2)}</p>
              <p className="text-xs text-slate-400">${deal.price.toFixed(2)} + ${deal.shipping.toFixed(2)} ship</p>
              <p className="mt-1 text-sm text-emerald-300">{deal.discountPct}% under ${deal.compAverage.toFixed(2)} comps</p>
            </div>
          </div>
          {deal.format === 'auction' ? (
            <p className="rounded-2xl bg-amber-400/10 px-3 py-2 text-sm text-amber-100">Current bid will likely rise before this auction ends.</p>
          ) : null}
          <div>
            <h3 className="text-sm font-semibold text-white">Recent exact sales</h3>
            <p className="mt-1 text-xs text-slate-400">Same year, set, parallel, serial run, and grade. Last 180 days.</p>
            <ul className="mt-2 space-y-2">
              {deal.sales.map((sale) => (
                <li key={sale.url}>
                  <a href={sale.url} target="_blank" rel="noopener noreferrer" className="block rounded-2xl bg-white/5 px-3 py-2 text-sm text-white">
                    <span className="font-semibold">${sale.price.toFixed(2)}</span>
                    <span className="mt-0.5 block text-xs text-slate-400">{sale.soldAt || sale.title}</span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
          <a
            href={deal.listingUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex h-14 items-center justify-center gap-2 rounded-2xl bg-white text-base font-semibold text-slate-950"
          >
            Open eBay listing
            <ExternalLink size={16} />
          </a>
        </div>
      ) : null}
    </Sheet>
  )
}
