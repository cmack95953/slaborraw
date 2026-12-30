import type { QueueCard, RoiSettings } from '../types'
import { formatPsaEntryString } from './psaFormatter'
import { computeRoi, formatMoney } from './roi'
import { computeVerdict } from './verdict'

export function psaExportLines(queue: QueueCard[]): string[] {
  return queue
    .filter((card) => card.analysis)
    .map((card) => formatPsaEntryString(card.analysis!.identification))
}

export function queueToCsv(queue: QueueCard[], settings: RoiSettings): string {
  const headers = [
    'example',
    'status',
    'year',
    'set',
    'card_number',
    'player',
    'parallel',
    'print_run',
    'psa_entry',
    'raw',
    'psa9',
    'psa10',
    'net_psa10',
    'net_psa9',
    'verdict',
    'reason',
  ]
  const rows = queue.map((card) => {
    const analysis = card.analysis
    if (!analysis) {
      return [card.example ? 'EXAMPLE DATA' : '', card.status, '', '', '', '', '', '', '', '', '', '', '', '', '', card.error ?? '']
    }
    const roi = computeRoi(analysis, settings)
    const verdict = computeVerdict(analysis, roi)
    const id = analysis.identification
    return [
      card.example ? 'EXAMPLE DATA' : '',
      card.status,
      id.year,
      id.setName,
      id.cardNumber,
      id.playerOrPokemon,
      id.officialParallel ?? '',
      id.printRun ?? '',
      formatPsaEntryString(id),
      analysis.comps.raw.average ?? '',
      analysis.comps.psa9.average ?? '',
      analysis.comps.psa10.average ?? '',
      roi.netPsa10 ?? '',
      roi.netPsa9 ?? '',
      verdict.label,
      verdict.reason,
    ]
  })
  return [headers, ...rows].map((row) => row.map(csvCell).join(',')).join('\n')
}

function csvCell(value: string | number): string {
  const text = String(value)
  if (/[",\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`
  return text
}

export function downloadText(filename: string, contents: string, mime: string): void {
  const blob = new Blob([contents], { type: mime })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

export { formatMoney }
