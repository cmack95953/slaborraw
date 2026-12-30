import { useState, type FormEvent } from 'react'

interface Props {
  busy: boolean
  error: string | null
  demoHint: boolean
  onSubmit: (passcode: string) => void
  onDemo: () => void
}

export function PasscodeScreen({ busy, error, demoHint, onSubmit, onDemo }: Props) {
  const [value, setValue] = useState('')

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (value.trim()) onSubmit(value.trim())
  }

  return (
    <div className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="w-full max-w-md rounded-3xl border border-slate-700/80 bg-[#1e293b] p-6 shadow-2xl shadow-black/40 sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-emerald-400">Collector desk</p>
        <h1 className="mt-2 font-display text-4xl text-white">SlabOrRaw</h1>
        <p className="mt-3 text-sm leading-6 text-slate-300">
          PSA grading ROI and submission assistant for sports cards and Pokémon. Enter the app passcode to
          unlock live card analysis.
        </p>
        <form className="mt-6 space-y-4" onSubmit={handleSubmit}>
          <label className="block text-sm font-medium text-slate-200">
            Passcode
            <input
              autoFocus
              type="password"
              autoComplete="current-password"
              value={value}
              onChange={(event) => setValue(event.target.value)}
              className="mt-2 w-full rounded-xl border border-slate-600 bg-[#0f172a] px-3 py-3 text-white outline-none ring-emerald-400/0 transition focus:border-emerald-400 focus:ring-4 focus:ring-emerald-400/20"
              placeholder="••••••••"
            />
          </label>
          {error ? <p className="text-sm text-rose-300">{error}</p> : null}
          <button
            type="submit"
            disabled={busy || !value.trim()}
            className="w-full rounded-xl bg-emerald-500 px-4 py-3 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? 'Checking…' : 'Unlock'}
          </button>
        </form>
        <button
          type="button"
          onClick={onDemo}
          className="mt-3 w-full rounded-xl border border-slate-600 px-4 py-3 text-sm font-medium text-slate-200 hover:border-slate-400"
        >
          View example data
        </button>
        {demoHint ? (
          <p className="mt-3 text-xs leading-5 text-amber-200">
            Demo mode is on. Example cards are labeled EXAMPLE DATA and are not live market comps.
          </p>
        ) : (
          <p className="mt-3 text-xs leading-5 text-slate-400">
            The passcode stays on this device for 30 days. Live analysis needs the Worker; example data works
            without it.
          </p>
        )}
      </div>
    </div>
  )
}
