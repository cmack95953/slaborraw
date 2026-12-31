import { CardImage } from './CardImage'
import { formatMoney } from '../lib/roi'
import { verifyLinks } from '../lib/searchLinks'
import type { CardAnalysis, CardIdentification } from '../types'

export function CardLookupPage({
  identification,
  imageUrl,
  stockImage,
  comps,
  sales,
  error,
  busy,
  onBack,
  onAdd,
  onVariant,
}: {
  identification: CardIdentification
  imageUrl: string | null
  stockImage: boolean
  comps: CardAnalysis['comps'] | null
  sales: Array<{ title: string; price: number | null; url: string; platform: string; soldAt: string | null }>
  error: string | null
  busy: boolean
  onBack: () => void
  onAdd: () => void
  onVariant?: () => void
}) {
  const links = verifyLinks(identification)
  const gradeValue = identification.slabbed
    ? identification.grade === '10' ? comps?.psa10.average : identification.grade === '9' ? comps?.psa9.average : comps?.raw.average
    : comps?.raw.average
  const soldQuery = identification.slabbed && identification.grader && identification.grade
    ? `${links.query} ${identification.grader} ${identification.grade}`
    : links.query
  return (
    <div className="px-4 pb-28 pt-4 safe-top">
      <button type="button" onClick={onBack} className="text-sm text-slate-300">Back</button>
      <div className="mt-3 flex gap-3">
        <div className="relative h-40 w-28 shrink-0 overflow-hidden rounded-2xl bg-[#1e293b]">
          <CardImage src={imageUrl} />
          {stockImage ? <span className="absolute inset-x-0 top-0 bg-black/70 text-center text-[9px] font-semibold text-white">Stock image</span> : null}
        </div>
        <div className="min-w-0">
          <h1 className="text-xl font-semibold text-white">{identification.playerOrPokemon}</h1>
          <p className="mt-1 text-sm text-teal-200">{[identification.year, identification.setName, identification.cardNumber ? `#${identification.cardNumber}` : ''].filter(Boolean).join(' ')}</p>
          {onVariant ? (
            <button type="button" onClick={onVariant} aria-label="Change variant" className="mt-2 flex min-h-11 items-center gap-2 rounded-xl border border-teal-300/30 bg-teal-300/10 px-3 py-2 text-left text-sm text-teal-100">
              <span className="text-xs text-slate-400">Variant</span>
              <span className="font-semibold">{identification.officialParallel || identification.subsetInsert || 'Base'}{identification.printRun ? ` ${identification.printRun}` : ''}</span>
              <span className="text-xs font-semibold text-teal-200">Change ›</span>
            </button>
          ) : null}
          {identification.slabbed ? <p className="mt-2 text-sm text-white">{identification.grader} {identification.grade} · Cert {identification.certNumber}</p> : null}
          <p className="mt-2 text-lg font-semibold text-white">{busy ? 'Pricing…' : formatMoney(gradeValue ?? null)}</p>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2">
        <Price label="Raw" value={comps?.raw.average ?? null} />
        <Price label="PSA 9" value={comps?.psa9.average ?? null} />
        <Price label="PSA 10" value={comps?.psa10.average ?? null} />
      </div>

      {error ? <p className="mt-3 rounded-2xl bg-rose-500/15 px-3 py-2 text-sm text-rose-100">{error}</p> : null}

      <h2 className="mt-5 text-sm font-semibold text-white">Recent sales</h2>
      <div className="mt-2 space-y-2">
        {sales.map((sale) => (
          <a key={sale.url + sale.title} href={sale.url} target="_blank" rel="noreferrer" className="block rounded-2xl bg-[#1e293b] px-3 py-2">
            <p className="truncate text-sm text-white">{sale.title}</p>
            <p className="text-xs text-slate-400">{sale.platform}{sale.price != null ? ` · ${formatMoney(sale.price)}` : ''}{sale.soldAt ? ` · ${sale.soldAt.slice(0, 10)}` : ''}</p>
          </a>
        ))}
        {!sales.length ? <p className="text-sm text-slate-400">No recent sales loaded. Use the links below.</p> : null}
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <LinkChip href={identification.slabbed ? `https://www.ebay.com/sch/i.html?_nkw=${encodeURIComponent(soldQuery)}&LH_Sold=1&LH_Complete=1&_sop=13` : links.ebayRaw} label="eBay sold" />
        <LinkChip href={identification.slabbed ? `https://app.cardladder.com/search?query=${encodeURIComponent(soldQuery)}` : links.cardLadder} label="Card Ladder" />
        <LinkChip href={identification.slabbed ? `https://130point.com/sales/?q=${encodeURIComponent(soldQuery)}` : links.point130} label="130point" />
        <LinkChip href={identification.slabbed ? `https://www.pricecharting.com/search-products?q=${encodeURIComponent(soldQuery)}&type=prices` : links.priceCharting} label="PriceCharting" />
        <LinkChip href={identification.slabbed ? `https://alt.xyz/browse?q=${encodeURIComponent(soldQuery)}` : links.alt} label="Alt" />
      </div>

      <button type="button" onClick={onAdd} className="mt-5 h-12 w-full rounded-2xl bg-teal-300 text-sm font-semibold text-slate-950">
        Add to Collection
      </button>
    </div>
  )
}

function Price({ label, value }: { label: string; value: number | null }) {
  return (
    <div className="rounded-2xl bg-[#1e293b] px-3 py-2">
      <p className="text-[11px] text-slate-400">{label}</p>
      <p className="text-sm font-semibold text-white">{formatMoney(value)}</p>
    </div>
  )
}

function LinkChip({ href, label }: { href: string; label: string }) {
  return <a href={href} target="_blank" rel="noreferrer" className="rounded-full bg-white/10 px-3 py-2 text-xs font-semibold text-white">{label}</a>
}
