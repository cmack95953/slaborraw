function latin1(bytes: Uint8Array): string {
  let text = ''
  for (let i = 0; i < bytes.length; i += 1) text += String.fromCharCode(bytes[i]!)
  return text
}

function unescapePdf(value: string): string {
  return value
    .replace(/\\([nrtbf()\\])/g, (_, ch: string) => ({ n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' }[ch] ?? ch))
    .replace(/\\(\d{1,3})/g, (_, oct: string) => String.fromCharCode(parseInt(oct, 8)))
}

async function inflate(bytes: Uint8Array): Promise<Uint8Array | null> {
  for (const format of ['deflate', 'deflate-raw'] as const) {
    try {
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream(format))
      return new Uint8Array(await new Response(stream).arrayBuffer())
    } catch {
      // try the other wrapper
    }
  }
  return null
}

function streamPayloads(data: Uint8Array): Array<{ header: string; bytes: Uint8Array }> {
  const text = latin1(data)
  const found: Array<{ header: string; bytes: Uint8Array }> = []
  const marker = /stream\r?\n/g
  let match: RegExpExecArray | null
  let consumedUntil = 0
  while ((match = marker.exec(text))) {
    if (match.index < consumedUntil) continue
    const start = match.index + match[0].length
    const header = text.slice(Math.max(0, match.index - 240), match.index)
    if (!header.includes('<<') || (!/\/Length\s+\d+/.test(header) && !/\/Filter\s*\//.test(header))) continue
    const lengthMatches = [...header.matchAll(/\/Length\s+(\d+)/g)]
    const lengthMatch = lengthMatches.at(-1) ?? null
    let end = lengthMatch ? start + Number(lengthMatch[1]) : text.indexOf('endstream', start)
    if (end < start || end > data.length) continue
    const trailer = text.slice(end, end + 16)
    if (!trailer.includes('endstream')) {
      const fallback = text.indexOf('endstream', start)
      if (fallback < 0) continue
      end = fallback
      while (end > start && (text[end - 1] === '\n' || text[end - 1] === '\r')) end -= 1
    }
    found.push({ header, bytes: data.subarray(start, end) })
    consumedUntil = end
    marker.lastIndex = end
  }
  return found
}

function textFromContent(content: string): string {
  const parts: string[] = []
  const token = /\((?:\\.|[^\\)])*\)\s*Tj|\[(.*?)\]\s*TJ/gs
  let match: RegExpExecArray | null
  while ((match = token.exec(content))) {
    if (match[0].endsWith('Tj')) {
      const raw = match[0].slice(1, match[0].lastIndexOf(')'))
      parts.push(unescapePdf(raw))
    } else {
      const inner = match[1] ?? ''
      const strings = [...inner.matchAll(/\((?:\\.|[^\\)])*\)/g)].map((item) => unescapePdf(item[0].slice(1, -1)))
      parts.push(strings.join(''))
    }
  }
  return parts.join('\n')
}

export async function extractPdfText(buffer: ArrayBuffer): Promise<string> {
  const data = new Uint8Array(buffer)
  const chunks: string[] = []
  for (const stream of streamPayloads(data)) {
    const decoded = /FlateDecode/.test(stream.header) ? await inflate(stream.bytes) : stream.bytes
    if (!decoded) continue
    const content = latin1(decoded)
    if (!content.includes('Tj') && !content.includes('TJ')) continue
    const text = textFromContent(content)
    if (text.trim()) chunks.push(text)
  }
  return chunks.join('\n')
}
