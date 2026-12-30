import { ANALYSIS_JSON_SCHEMA, cardAnalysisSchema, type CardAnalysis } from './schema'
import { repairPrompt, SYSTEM_PROMPT, userPrompt } from './prompt'

const XAI_RESPONSES_URL = 'https://api.grok.com/v1/responses'

interface AnalyzeInput {
  apiKey: string
  model: string
  images: string[]
  textOverride?: string
  textOnly?: string
}

interface XaiResponse {
  output?: Array<{
    type?: string
    content?: Array<{ type?: string; text?: string; annotations?: Array<{ url?: string }> }>
  }>
  output_text?: string
  citations?: Array<string | { url?: string }>
}

export async function analyzeWithGrok(input: AnalyzeInput): Promise<CardAnalysis> {
  const first = await callResponses(input, [
    { role: 'system', content: SYSTEM_PROMPT },
    {
      role: 'user',
      content: [
        { type: 'input_text', text: userPrompt({ ...input, imageCount: input.images.length }) },
        ...input.images.map((image) => ({
          type: 'input_image',
          image_url: image,
          detail: 'high',
        })),
      ],
    },
  ])

  const parsed = parseAnalysis(first.text)
  if (parsed.success) {
    return mergeCitations(parsed.data, first.citations)
  }

  const repaired = await callResponses(input, [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: repairPrompt(first.text, parsed.error) },
  ])
  const second = parseAnalysis(repaired.text)
  if (!second.success) {
    throw new Error(`Model JSON failed validation after repair: ${second.error}`)
  }
  return mergeCitations(second.data, [...first.citations, ...repaired.citations])
}

async function callResponses(
  input: AnalyzeInput,
  messages: unknown[],
): Promise<{ text: string; citations: string[] }> {
  const body = {
    model: input.model,
    store: false,
    input: messages,
    tools: [
      {
        type: 'web_search',
        enable_image_understanding: true,
      },
    ],
    text: {
      format: {
        type: 'json_schema',
        name: 'card_analysis',
        schema: ANALYSIS_JSON_SCHEMA,
        strict: true,
      },
    },
  }

  let response = await postXai(input.apiKey, body)
  if (!response.ok && response.status === 400) {
    // Some model/tool combinations reject json_schema together with server-side tools.
    const fallback = { ...body }
    delete (fallback as { text?: unknown }).text
    response = await postXai(input.apiKey, fallback)
  }

  const payload = (await response.json()) as XaiResponse & { error?: { message?: string } | string }
  if (!response.ok) {
    const message =
      typeof payload.error === 'string'
        ? payload.error
        : payload.error?.message || `xAI request failed (${response.status})`
    throw new Error(message)
  }

  return {
    text: extractText(payload),
    citations: extractCitations(payload),
  }
}

async function postXai(apiKey: string, body: unknown): Promise<Response> {
  return fetch(XAI_RESPONSES_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  })
}

function extractText(payload: XaiResponse): string {
  if (payload.output_text?.trim()) return payload.output_text
  const chunks: string[] = []
  for (const item of payload.output ?? []) {
    for (const part of item.content ?? []) {
      if (part.type === 'output_text' && part.text) chunks.push(part.text)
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

function parseAnalysis(text: string): { success: true; data: CardAnalysis } | { success: false; error: string } {
  const jsonText = extractJson(text)
  if (!jsonText) return { success: false, error: 'No JSON object found in model output' }
  try {
    const parsed = cardAnalysisSchema.safeParse(JSON.parse(jsonText))
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues.map((issue) => issue.message).join('; ') }
    }
    return { success: true, data: parsed.data }
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'JSON parse failed' }
  }
}

function extractJson(text: string): string | null {
  const trimmed = text.trim()
  if (trimmed.startsWith('{')) return trimmed
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/)
  if (fenced?.[1]) return fenced[1].trim()
  const start = trimmed.indexOf('{')
  const end = trimmed.lastIndexOf('}')
  if (start >= 0 && end > start) return trimmed.slice(start, end + 1)
  return null
}

function mergeCitations(analysis: CardAnalysis, citations: string[]): CardAnalysis {
  const urls = [...new Set([...analysis.comps.sourceUrls, ...citations])].filter((url) => url.startsWith('http'))
  return {
    ...analysis,
    comps: {
      ...analysis.comps,
      sourceUrls: urls,
    },
  }
}
