import { friendlyXaiError } from './xaiError'

const XAI_RESPONSES_URL = 'https://api.grok.com/v1/responses'

export interface JsonSchemaFormat {
  name: string
  schema: Record<string, unknown>
}

export interface XaiCall {
  apiKey: string
  model: string
  system: string
  text: string
  images?: string[]
  imageDetail?: 'low' | 'high'
  search?: boolean
  format: JsonSchemaFormat
}

interface XaiResponse {
  output?: Array<{
    type?: string
    content?: Array<{ type?: string; text?: string; annotations?: Array<{ url?: string }> }>
  }>
  output_text?: string | null
  citations?: Array<string | { url?: string }>
}

export async function callGrok(call: XaiCall): Promise<{ text: string; citations: string[]; ms: number }> {
  const started = Date.now()
  const content: unknown[] = [{ type: 'input_text', text: call.text }]
  for (const image of call.images ?? []) {
    content.push({
      type: 'input_image',
      image_url: image,
      detail: call.imageDetail ?? 'high',
    })
  }

  const body: Record<string, unknown> = {
    model: call.model,
    store: false,
    input: [
      { role: 'system', content: call.system },
      { role: 'user', content },
    ],
    text: {
      format: {
        type: 'json_schema',
        name: call.format.name,
        schema: call.format.schema,
        strict: true,
      },
    },
  }
  if (call.search) {
    body.tools = [{ type: 'web_search' }]
  }

  const response = await fetch(XAI_RESPONSES_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${call.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  })

  const payload = (await response.json()) as XaiResponse & { error?: { message?: string } | string }
  if (!response.ok) {
    const message =
      typeof payload.error === 'string'
        ? payload.error
        : payload.error?.message || `xAI request failed (${response.status})`
    throw new Error(friendlyXaiError(response.status, message))
  }

  return {
    text: extractText(payload),
    citations: extractCitations(payload),
    ms: Date.now() - started,
  }
}

export function extractJson(text: string): string | null {
  const trimmed = text.trim()
  if (!trimmed) return null
  if (trimmed.startsWith('{')) return trimmed
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/)
  if (fenced?.[1]) return fenced[1].trim()
  const start = trimmed.indexOf('{')
  const end = trimmed.lastIndexOf('}')
  if (start >= 0 && end > start) return trimmed.slice(start, end + 1)
  return null
}

function extractText(payload: XaiResponse): string {
  if (payload.output_text?.trim()) return payload.output_text
  const chunks: string[] = []
  for (const item of payload.output ?? []) {
    for (const part of item.content ?? []) {
      if (part.text) chunks.push(part.text)
    }
  }
  return chunks.join('\n').trim()
}

function extractCitations(payload: XaiResponse): string[] {
  const urls = new Set<string>()
  for (const citation of payload.citations ?? []) {
    if (typeof citation === 'string') urls.add(citation)
    else if (citation.url) urls.add(citation.url)
  }
  for (const item of payload.output ?? []) {
    for (const part of item.content ?? []) {
      for (const annotation of part.annotations ?? []) {
        if (annotation.url) urls.add(annotation.url)
      }
    }
  }
  return [...urls]
}
