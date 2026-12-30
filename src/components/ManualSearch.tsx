import { useState } from 'react'

export function ManualSearch({
  open,
  title,
  onClose,
  onSubmit,
}: {
  open: boolean
  title: string
  onClose: () => void
  onSubmit: (query: string) => void
}) {
  const [query, setQuery] = useState('')
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/60">
      <form
        className="w-full rounded-t-[28px] bg-[#0f172a] px-4 pb-6 pt-4 safe-bottom"
        onSubmit={(event) => {
          event.preventDefault()
          if (!query.trim()) return
          onSubmit(query.trim())
          setQuery('')
        }}
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-semibold text-white">{title}</h2>
          <button type="button" onClick={onClose} className="text-sm text-slate-300">Close</button>
        </div>
        <input
          autoFocus
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Player, Pokémon, set, or card number"
          className="h-12 w-full rounded-2xl border border-white/10 bg-[#1e293b] px-3 text-sm text-white"
        />
        <button type="submit" className="mt-3 h-12 w-full rounded-2xl bg-teal-300 text-sm font-semibold text-slate-950">
          Look up card
        </button>
      </form>
    </div>
  )
}
