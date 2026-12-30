import { FEE_PRESETS } from '../lib/roi'
import type { RoiSettings } from '../types'
import { Sheet } from './Sheet'

export function SettingsSheet({
  open,
  settings,
  syncKey,
  onClose,
  onChange,
  onSyncKey,
  ebayLabel,
  onConnectEbay,
}: {
  open: boolean
  settings: RoiSettings
  syncKey: string
  onClose: () => void
  onChange: (settings: RoiSettings) => void
  onSyncKey: (key: string) => void
  ebayLabel: string
  onConnectEbay: () => void
}) {
  return (
    <Sheet open={open} title="Fees" onClose={onClose}>
      <div className="grid grid-cols-2 gap-2">
        {FEE_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            onClick={() => onChange({ ...settings, gradingFee: preset.fee })}
            className={`h-12 rounded-2xl text-sm font-semibold ${settings.gradingFee === preset.fee ? 'bg-emerald-400 text-slate-950' : 'bg-[#0f172a] text-slate-200'}`}
          >
            {preset.label} ${preset.fee}
          </button>
        ))}
      </div>
      <label className="mt-4 block text-sm text-slate-300">
        Custom fee
        <input
          type="number"
          value={settings.gradingFee}
          onChange={(event) => onChange({ ...settings, gradingFee: Number(event.target.value) || 0 })}
          className="mt-1 h-12 w-full rounded-2xl border border-white/10 bg-[#0f172a] px-3 text-white"
        />
      </label>
      <label className="mt-3 block text-sm text-slate-300">
        Shipping / insurance
        <input
          type="number"
          value={settings.shippingBuffer}
          onChange={(event) => onChange({ ...settings, shippingBuffer: Number(event.target.value) || 0 })}
          className="mt-1 h-12 w-full rounded-2xl border border-white/10 bg-[#0f172a] px-3 text-white"
        />
      </label>
      <label className="mt-3 block text-sm text-slate-300">
        Selling fee %
        <input
          type="number"
          value={settings.sellingFeePct}
          onChange={(event) => onChange({ ...settings, sellingFeePct: Number(event.target.value) || 0 })}
          className="mt-1 h-12 w-full rounded-2xl border border-white/10 bg-[#0f172a] px-3 text-white"
        />
      </label>
      <div className="mt-5 rounded-2xl bg-[#0f172a] p-3">
        <p className="text-sm font-semibold text-white">eBay</p>
        <p className="mt-1 text-xs leading-5 text-slate-400">{ebayLabel}</p>
        <button type="button" onClick={onConnectEbay} className="mt-3 h-11 w-full rounded-2xl bg-white text-sm font-semibold text-slate-950">
          Connect eBay
        </button>
      </div>
      <div className="mt-5 rounded-2xl bg-[#0f172a] p-3">
        <p className="text-sm font-semibold text-white">Sync key</p>
        <p className="mt-1 text-xs leading-5 text-slate-400">This private key keeps History the same on your phone and computer. It is separate from the app passcode.</p>
        <p className="mt-2 break-all font-mono text-xs text-emerald-200">{syncKey}</p>
        <button
          type="button"
          onClick={() => void navigator.clipboard.writeText(syncKey)}
          className="mt-3 h-11 w-full rounded-2xl bg-white text-sm font-semibold text-slate-950"
        >
          Copy
        </button>
        <label className="mt-3 block text-sm text-slate-300">
          Enter key on another device
          <input
            defaultValue=""
            placeholder="Paste sync key"
            onBlur={(event) => {
              const next = event.target.value.trim()
              if (next.length >= 32) onSyncKey(next)
            }}
            className="mt-1 h-12 w-full rounded-2xl border border-white/10 bg-[#1e293b] px-3 text-white"
          />
        </label>
      </div>
    </Sheet>
  )
}
