export function detectGraderLabel(cert: string): 'PSA' | 'CGC' | 'BGS' | 'SGC' | 'TAG' | null {
  const value = cert.trim().toUpperCase().replace(/[\s-]/g, '')
  if (value.startsWith('PSA') || /^\d{8,9}$/.test(value)) return 'PSA'
  if (value.startsWith('CGC') || /^\d{12,14}$/.test(value)) return 'CGC'
  if (value.startsWith('BGS') || value.startsWith('BVG') || /^\d{10}$/.test(value)) return 'BGS'
  if (value.startsWith('SGC') || /^\d{6,7}$/.test(value)) return 'SGC'
  if (value.startsWith('TAG')) return 'TAG'
  return null
}
