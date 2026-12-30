import { FEE_PRESETS } from '../lib/roi'
import type { RoiSettings } from '../types'

interface Props {
  settings: RoiSettings
  onChange: (settings: RoiSettings) => void
}

export function SettingsBar({ settings, onChange }: Props) {
  return (
    <div className="rounded-2xl border border-slate-700/80 bg-[#1e293b] p-3 sm:p-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-[140px] flex-1 text-xs font-medium text-slate-300">
          PSA fee / card
          <input
            type="number"
            min={0}
            step={1}
            value={settings.gradingFee}
            onChange={(event) => onChange({ ...settings, gradingFee: Number(event.target.value) || 0 })}
            className="mt-1 w-full rounded-lg border border-slate-600 bg-[#0f172a] px-3 py-2 text-sm text-white"
          />
        </label>
        <label className="min-w-[140px] flex-1 text-xs font-medium text-slate-300">
          Shipping / insurance
          <input
            type="number"
            min={0}
            step={1}
            value={settings.shippingBuffer}
            onChange={(event) => onChange({ ...settings, shippingBuffer: Number(event.target.value) || 0 })}
            className="mt-1 w-full rounded-lg border border-slate-600 bg-[#0f172a] px-3 py-2 text-sm text-white"
          />
        </label>
        <label className="min-w-[120px] flex-1 text-xs font-medium text-slate-300">
          Selling fee %
          <input
            type="number"
            min={0}
            max={40}
            step={0.5}
            value={settings.sellingFeePct}
            onChange={(event) => onChange({ ...settings, sellingFeePct: Number(event.target.value) || 0 })}
            className="mt-1 w-full rounded-lg border border-slate-600 bg-[#0f172a] px-3 py-2 text-sm text-white"
          />
        </label>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {FEE_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            onClick={() => onChange({ ...settings, gradingFee: preset.fee })}
            className={`rounded-full px-3 py-1 text-xs font-semibold ring-1 transition ${
              settings.gradingFee === preset.fee
                ? 'bg-emerald-500/20 text-emerald-200 ring-emerald-400/40'
                : 'bg-slate-800 text-slate-300 ring-slate-600 hover:ring-slate-400'
            }`}
          >
            {preset.label} ${preset.fee}
          </button>
        ))}
      </div>
    </div>
  )
}
