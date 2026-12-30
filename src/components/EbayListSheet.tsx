import { useEffect, useState } from 'react'
import { ebayPolicies, publishEbayListing, type EbayPolicies } from '../lib/api'
import { listingCategory, listingDescription, listingPrice, listingTitle, ungradedConditionId } from '../lib/ebayListing'
import type { QueueCard } from '../types'
import { CONDITION_LABELS } from '../lib/collection'

export function EbayListSheet({
  card,
  passcode,
  syncKey,
  onClose,
  onPublished,
}: {
  card: QueueCard | null
  passcode: string
  syncKey: string
  onClose: () => void
  onPublished: (listingId: string) => void
}) {
  const analysis = card?.analysis
  const [title, setTitle] = useState('')
  const [price, setPrice] = useState('')
  const [description, setDescription] = useState('')
  const [policies, setPolicies] = useState<EbayPolicies | null>(null)
  const [fulfillment, setFulfillment] = useState('')
  const [payment, setPayment] = useState('')
  const [returns, setReturns] = useState('')
  const [location, setLocation] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!card || !analysis) return
    setTitle(listingTitle(analysis.identification))
    setPrice(String(listingPrice(analysis.comps.raw.average) || ''))
    setDescription(listingDescription(analysis.identification, CONDITION_LABELS[card.condition]))
    setError(null)
    void ebayPolicies(passcode, syncKey).then((next) => {
      setPolicies(next)
      setFulfillment(next.fulfillment[0]?.id || '')
      setPayment(next.payment[0]?.id || '')
      setReturns(next.returns[0]?.id || '')
      setLocation(next.locations[0]?.id || '')
    }).catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load eBay policies'))
  }, [card, analysis, passcode, syncKey])

  if (!card || !analysis) return null
  const categoryId = listingCategory(analysis.identification)

  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/60" onClick={onClose}>
      <form
        className="max-h-[90dvh] w-full overflow-y-auto rounded-t-[28px] bg-[#0f172a] px-4 pb-6 pt-4 safe-bottom"
        onClick={(event) => event.stopPropagation()}
        onSubmit={(event) => {
          event.preventDefault()
          setBusy(true)
          const slab = analysis.identification.slabbed
          void publishEbayListing(passcode, syncKey, {
            sku: `sor-${card.id}`.slice(0, 50),
            title: title.slice(0, 80),
            description,
            price: Number(price),
            quantity: card.quantity,
            categoryId,
            imageDataUrls: card.images,
            aspects: {
              'Player/Athlete': [analysis.identification.playerOrPokemon],
              Set: [analysis.identification.setName],
              Season: [analysis.identification.year],
              'Card Number': [analysis.identification.cardNumber],
              Parallel: [analysis.identification.officialParallel || 'Base'],
              Autographed: [analysis.identification.isAuto ? 'Yes' : 'No'],
              'Serial Numbered': [analysis.identification.printRun ? 'Yes' : 'No'],
            },
            condition: slab ? 'LIKE_NEW' : 'USED_VERY_GOOD',
            conditionDescriptors: slab
              ? [
                  { name: '27501', values: [analysis.identification.grader === 'PSA' ? '275010' : '2750123'] },
                  { name: '27502', values: [analysis.identification.grade === '10' ? '275020' : '275022'] },
                  ...(analysis.identification.certNumber ? [{ name: '27503', additionalInfo: analysis.identification.certNumber }] : []),
                ]
              : [{ name: '40001', values: [ungradedConditionId(card.condition, categoryId)] }],
            fulfillmentPolicyId: fulfillment,
            paymentPolicyId: payment,
            returnPolicyId: returns,
            merchantLocationKey: location,
          }).then((result) => onPublished(result.listingId)).catch((err: unknown) => {
            setError(err instanceof Error ? err.message : 'Publish failed')
          }).finally(() => setBusy(false))
        }}
      >
        <h2 className="text-base font-semibold text-white">List on eBay</h2>
        <p className="mt-1 text-xs text-slate-400">Nothing publishes until you confirm.</p>
        <div className="mt-3 flex gap-2">
          {card.images.map((src) => <img key={src} src={src} alt="" className="h-16 w-12 rounded-lg object-cover" />)}
        </div>
        <label className="mt-3 block text-sm text-slate-300">Title<input value={title} maxLength={80} onChange={(event) => setTitle(event.target.value)} className="mt-1 h-12 w-full rounded-2xl border border-white/10 bg-[#1e293b] px-3 text-white" /></label>
        <label className="mt-3 block text-sm text-slate-300">Buy It Now price<input value={price} onChange={(event) => setPrice(event.target.value)} className="mt-1 h-12 w-full rounded-2xl border border-white/10 bg-[#1e293b] px-3 text-white" /></label>
        <label className="mt-3 block text-sm text-slate-300">Description<textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={4} className="mt-1 w-full rounded-2xl border border-white/10 bg-[#1e293b] px-3 py-2 text-white" /></label>
        <PolicySelect label="Shipping policy" value={fulfillment} options={policies?.fulfillment ?? []} onChange={setFulfillment} />
        <PolicySelect label="Payment policy" value={payment} options={policies?.payment ?? []} onChange={setPayment} />
        <PolicySelect label="Return policy" value={returns} options={policies?.returns ?? []} onChange={setReturns} />
        <PolicySelect label="Location" value={location} options={policies?.locations ?? []} onChange={setLocation} />
        {error ? <p className="mt-3 text-sm text-rose-200">{error}</p> : null}
        <button type="submit" disabled={busy || !fulfillment || !payment || !returns || !location} className="mt-4 h-12 w-full rounded-2xl bg-teal-300 text-sm font-semibold text-slate-950 disabled:opacity-40">
          {busy ? 'Publishing…' : 'Publish listing'}
        </button>
      </form>
    </div>
  )
}

function PolicySelect({ label, value, options, onChange }: { label: string; value: string; options: Array<{ id: string; name: string }>; onChange: (value: string) => void }) {
  return (
    <label className="mt-3 block text-sm text-slate-300">
      {label}
      <select value={value} onChange={(event) => onChange(event.target.value)} className="mt-1 h-12 w-full rounded-2xl border border-white/10 bg-[#1e293b] px-3 text-white">
        {options.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
      </select>
    </label>
  )
}
