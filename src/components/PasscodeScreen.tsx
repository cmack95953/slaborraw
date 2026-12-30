import { useEffect, useRef, useState, type FormEvent } from 'react'
import { motion, useReducedMotion } from 'framer-motion'

interface Props {
  busy: boolean
  error: string | null
  onSubmit: (passcode: string) => void
  onDemo: () => void
}

export function PasscodeScreen({ busy, error, onSubmit, onDemo }: Props) {
  const [value, setValue] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const reduce = useReducedMotion()

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (value.trim()) onSubmit(value.trim())
  }

  return (
    <div className="flex min-h-dvh items-center justify-center px-5 safe-top safe-bottom">
      <motion.div
        initial={reduce ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-sm rounded-[28px] border border-white/10 bg-[#1e293b]/90 p-6 shadow-2xl shadow-black/40"
      >
        <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-emerald-400">SlabOrRaw</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-white">Unlock the desk</h1>
        <p className="mt-2 text-sm leading-6 text-slate-400">
          Snap cards, price them from live comps, and decide slab or raw. The passcode stays on this phone for 30 days.
        </p>
        <form className="mt-6 space-y-3" onSubmit={handleSubmit}>
          <input
            ref={inputRef}
            autoFocus
            type="password"
            autoComplete="current-password"
            enterKeyHint="go"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            className="h-12 w-full rounded-2xl border border-white/10 bg-[#0f172a] px-4 text-base text-white outline-none focus:border-emerald-400"
            placeholder="Passcode"
          />
          {error ? <p className="text-sm text-rose-300">{error}</p> : null}
          <button
            type="submit"
            disabled={busy || !value.trim()}
            className="h-12 w-full rounded-2xl bg-emerald-400 text-sm font-semibold text-slate-950 disabled:opacity-50"
          >
            {busy ? 'Checking…' : 'Continue'}
          </button>
        </form>
        <button type="button" onClick={onDemo} className="mt-3 h-12 w-full rounded-2xl border border-white/10 text-sm font-medium text-slate-200">
          View example data
        </button>
      </motion.div>
    </div>
  )
}
