function latin1(bytes: Uint8Array): string {
  let text = ''
  for (let i = 0; i < bytes.length; i += 1) text += String.fromCharCode(bytes[i]!)
  return text
}

async function inflateRaw(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

function u16(bytes: Uint8Array, offset: number): number {
  return bytes[offset]! | (bytes[offset + 1]! << 8)
}

function u32(bytes: Uint8Array, offset: number): number {
  return (bytes[offset]! | (bytes[offset + 1]! << 8) | (bytes[offset + 2]! << 16) | (bytes[offset + 3]! << 24)) >>> 0
}

async function unzip(buffer: ArrayBuffer): Promise<Map<string, string>> {
  const data = new Uint8Array(buffer)
  const files = new Map<string, string>()
  let offset = 0
  while (offset + 30 < data.length) {
    if (u32(data, offset) !== 0x04034b50) break
    const method = u16(data, offset + 8)
    const compressed = u32(data, offset + 18)
    const nameLen = u16(data, offset + 26)
    const extraLen = u16(data, offset + 28)
    const name = latin1(data.subarray(offset + 30, offset + 30 + nameLen))
    const start = offset + 30 + nameLen + extraLen
    const payload = data.subarray(start, start + compressed)
    const raw = method === 0 ? payload : method === 8 ? await inflateRaw(payload) : null
    if (raw && /\.(xml|rels)$/i.test(name)) files.set(name, new TextDecoder().decode(raw))
    offset = start + compressed
  }
  return files
}

function decodeXml(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)))
}

export async function extractXlsxText(buffer: ArrayBuffer): Promise<string> {
  const files = await unzip(buffer)
  const shared = files.get('xl/sharedStrings.xml') ?? ''
  const strings = [...shared.matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((match) => decodeXml(match[1] ?? ''))
  const rows: string[] = []
  for (const [name, xml] of files) {
    if (!name.startsWith('xl/worksheets/')) continue
    for (const row of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
      const cells: string[] = []
      for (const cell of row[1]!.matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)) {
        const attrs = cell[1] ?? ''
        const body = cell[2] ?? ''
        const value = body.match(/<v>([^<]*)<\/v>/)?.[1] ?? body.match(/<t[^>]*>([^<]*)<\/t>/)?.[1] ?? ''
        cells.push(attrs.includes('t="s"') ? (strings[Number(value)] ?? '') : decodeXml(value))
      }
      if (cells.some(Boolean)) rows.push(cells.join('\t'))
    }
  }
  return rows.join('\n')
}
