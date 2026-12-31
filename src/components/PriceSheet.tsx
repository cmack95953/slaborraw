import { ExternalLink } from 'lucide-react'
import type { CardIdentification } from '../types'
import { saleLinks, type SaleGrade } from '../lib/searchLinks'
import { Sheet } from './Sheet'

const LABELS: Record<SaleGrade, string> = {
  raw: 'Raw sales',
  psa9: 'PSA 9 sales',
  psa10: 'PSA 10 sales',
}

export function PriceSheet({
  card,
  grade,
  onClose,
  onCopied,
  sales = [],
}: {
  card: CardIdentification | null
  grade: SaleGrade | null
  onClose: () => void
  onCopied: () => void
  sales?: Array<{ title: string; price: number | null; soldAt: string | null; url: string }>
}) {
  const links = card && grade ? saleLinks(card, grade) : null
  return (
    <Sheet open={Boolean(links)} title={grade ? LABELS[grade] : 'Sales'} onClose={onClose}>
      {links ? (
        <div className="space-y-3">
          <p className="text-sm leading-5 text-slate-400">{links.query}</p>
          {sales.length ? (
            <ul className="space-y-2">
              {sales.map((sale) => (
                <li key={sale.url || sale.title}>
                  <a href={sale.url} target="_blank" rel="noopener noreferrer" className="block rounded-2xl bg-white/5 px-3 py-2 text-sm text-white">
                    <span className="font-semibold">{sale.price == null ? 'Sale' : `$${sale.price.toFixed(2)}`}</span>
                    <span className="mt-0.5 block text-xs text-slate-400">{sale.soldAt || sale.title}</span>
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-300">No sales found</p>
          )}
          <a
            href={links.ebay}
            target="_blank"
            rel="noopener noreferrer"
            className="flex h-14 items-center justify-center gap-2 rounded-2xl bg-white text-base font-semibold text-slate-950 active:scale-[0.99]"
          >
            eBay Sold
            <ExternalLink size={16} />
          </a>
          <a
            href={links.cardLadder}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => {
              void navigator.clipboard.writeText(links.query).then(onCopied).catch(() => undefined)
            }}
            className="flex h-14 items-center justify-center gap-2 rounded-2xl bg-emerald-400 text-base font-semibold text-slate-950 active:scale-[0.99]"
          >
            Card Ladder
            <ExternalLink size={16} />
          </a>
        </div>
      ) : null}
    </Sheet>
  )
}
