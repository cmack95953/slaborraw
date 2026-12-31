import type { RoiSettings } from '../types'
import { SettingsPanel } from './SettingsPanel'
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
      <SettingsPanel
        settings={settings}
        syncKey={syncKey}
        onChange={onChange}
        onSyncKey={onSyncKey}
        ebayLabel={ebayLabel}
        onConnectEbay={onConnectEbay}
      />
    </Sheet>
  )
}
