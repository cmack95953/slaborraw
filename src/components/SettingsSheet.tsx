import { FEE_PRESETS } from '../lib/roi'
import type { RoiSettings } from '../types'
import { Sheet } from './Sheet'

export function SettingsSheet({
  open,
  settings,
  onClose,
  onChange,
}: {
  open: boolean
  settings: RoiSettings
  onClose: () => void
  onChange: (settings: RoiSettings) => void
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
    </Sheet>
  )
}
