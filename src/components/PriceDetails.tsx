import { useEffect, useState } from 'react'
import { readPricingDebug, subscribePricingDebug, type PricingDebug } from '../lib/deviceSold'

/** Small collapsed expander under the price row showing what the last price lookup tried. */
export function PriceDetails() {
  const [debug, setDebug] = useState<PricingDebug | null>(() => readPricingDebug())
  useEffect(() => subscribePricingDebug(() => setDebug(readPricingDebug())), [])
  return (
    <details className="mt-2 rounded-xl border border-white/5 bg-[#0f172a]/60 px-3 py-1.5 text-[11px] text-slate-400">
      <summary className="cursor-pointer select-none text-slate-400">Price details</summary>
      {!debug ? (
        <p className="mt-1">No price lookup recorded since the app opened. Tap Refresh price to record one.</p>
      ) : (
        <div className="mt-1 space-y-2">
          <p>Result source: {debug.source}</p>
          {debug.grades.map((grade) => (
            <div key={grade.grade}>
              <p className="font-semibold text-slate-300">{grade.grade.toUpperCase()}</p>
              {grade.attempts?.length ? grade.attempts.map((attempt, index) => (
                <p key={index} className="break-words">
                  {attempt.via}: "{attempt.query}" · HTTP {attempt.status ?? '—'} · challenge {attempt.challenged ? 'yes' : 'no'} · parsed {attempt.parsed} · matched {attempt.matched}{attempt.error ? ' · ' + attempt.error : ''}
                </p>
              )) : (
                <p className="break-words">device eBay: HTTP {grade.status ?? '—'} · parsed {grade.parsed} · matched {grade.kept.length}{grade.error ? ' · ' + grade.error : ''}</p>
              )}
            </div>
          ))}
          {debug.worker?.map((grade) => (
            <div key={'worker-' + grade.grade}>
              <p className="font-semibold text-slate-300">Worker · {grade.grade.toUpperCase()} · {grade.source}{grade.cached ? ' (cached)' : ''}</p>
              {grade.attempts.length ? grade.attempts.map((attempt, index) => (
                <p key={index} className="break-words">"{attempt.query}" · listings returned {attempt.returned} · matched {attempt.kept}</p>
              )) : grade.queries.map((query) => <p key={query} className="break-words">"{query}"</p>)}
            </div>
          ))}
          {!debug.worker && debug.source !== 'device eBay' ? <p>Worker search returned {debug.grades[0]?.kept.length ?? 0} matched sales.</p> : null}
        </div>
      )}
    </details>
  )
}
