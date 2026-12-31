import { callGrok, extractJson } from './xai'
import { friendlyXaiError } from './xaiError'

export type CertGrader = 'PSA' | 'CGC' | 'BGS' | 'SGC' | 'TAG'

export interface CertResult {
  found: boolean
  grader: CertGrader
  certNumber: string
  grade: string | null
  year: string
  setName: string
  player: string
  cardNumber: string
  variety: string | null
  imageUrl: string | null
  source: string
}

export function detectGrader(cert: string): CertGrader | null {
  const value = cert.trim().toUpperCase().replace(/[\s-]/g, '')
  if (value.startsWith('PSA')) return 'PSA'
  if (value.startsWith('CGC')) return 'CGC'
  if (value.startsWith('BGS') || value.startsWith('BVG') || value.startsWith('BECKETT')) return 'BGS'
  if (value.startsWith('SGC')) return 'SGC'
  if (value.startsWith('TAG')) return 'TAG'
  if (/^\d{7}-\d{3}$/.test(cert.trim())) return 'SGC'
  if (/^[A-Z]\d{7}$/.test(value)) return 'TAG'
  if (/^\d{8,9}$/.test(value)) return 'PSA'
  if (/^\d{10}$/.test(value)) return 'BGS'
  if (/^\d{6,7}$/.test(value)) return 'SGC'
  if (/^\d{12,14}$/.test(value)) return 'CGC'
  return null
}

export function normalizeCert(cert: string): string {
  return cert.trim().toUpperCase().replace(/^(PSA|CGC|BGS|BVG|SGC|TAG)[\s-]*/, '').replace(/\s+/g, '')
}

function gradeNumber(raw: string | null | undefined): string | null {
  if (!raw) return null
  const match = raw.match(/(\d+(?:\.\d+)?)/)
  return match?.[1] ?? raw.trim()
}

function pageUrl(grader: CertGrader, cert: string): string {
  if (grader === 'PSA') return `https://www.psacard.com/cert/${encodeURIComponent(cert)}`
  if (grader === 'CGC') return `https://www.cgccards.com/certlookup/${encodeURIComponent(cert)}/`
  if (grader === 'BGS') return `https://www.beckett.com/grading/card-lookup?item_id=${encodeURIComponent(cert)}&item_type=BGS`
  if (grader === 'SGC') return `https://www.gosgc.com/cert-code-lookup?cert=${encodeURIComponent(cert)}`
  return `https://my.taggrading.com/card/${encodeURIComponent(cert)}`
}

function textOf(html: string): string {
  return html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
}

function field(text: string, labels: string[]): string {
  for (const label of labels) {
    const match = text.match(new RegExp(`${label}\\s*[:#]?\\s*([A-Za-z0-9][A-Za-z0-9 .,'/#-]{0,40}?)(?=\\s+(?:Year|Brand|Set|Subject|Player|Card Number|Card No|Number|Grade|Variety)\\b|$)`, 'i'))
    if (match?.[1]) return match[1].trim()
  }
  return ''
}

export function parseCertPage(html: string, grader: CertGrader, cert: string): CertResult | null {
  const text = textOf(html)
  if (/not found|no record|invalid cert|unable to locate/i.test(text) && !/grade/i.test(text)) return null
  const grade = gradeNumber(field(text, ['Card Grade', 'Grade', 'Final Grade']))
  const player = field(text, ['Subject', 'Player', 'Card Name', 'Name'])
  const year = field(text, ['Year']).match(/\d{4}/)?.[0] || ''
  const setName = field(text, ['Brand', 'Set', 'Card Set'])
  const cardNumber = field(text, ['Card Number', 'Card No', 'Number']).replace(/^#/, '')
  if (!grade && !player) return null
  const image = html.match(/https?:\/\/[^"' ]+\.(?:jpg|jpeg|png|webp)/i)?.[0] ?? null
  return {
    found: true,
    grader,
    certNumber: cert,
    grade,
    year,
    setName,
    player,
    cardNumber,
    variety: field(text, ['Variety', 'Pedigree']) || null,
    imageUrl: image,
    source: pageUrl(grader, cert),
  }
}

export function mapPsaCert(cert: string, certData: Record<string, string | number | null | undefined>): CertResult | null {
  const player = String(certData.Subject || '').trim()
  const grade = gradeNumber(String(certData.CardGrade || certData.GradeDescription || ''))
  if (!player && !grade) return null
  const year = String(certData.YearIssued || certData.Year || '').match(/\d{4}/)?.[0] || String(certData.YearIssued || certData.Year || '')
  const brand = String(certData.Brand || '').trim()
  const variety = String(certData.Variety || '').trim()
  return {
    found: true,
    grader: 'PSA',
    certNumber: cert,
    grade,
    year,
    setName: [brand, variety].filter(Boolean).join(' ') || brand,
    player,
    cardNumber: String(certData.CardNumber || '').replace(/^#/, ''),
    variety: variety || null,
    imageUrl: String(certData.ImageURL || certData.ImageUrl || '') || null,
    source: 'psa-api',
  }
}

async function psaApi(cert: string, token: string): Promise<CertResult | null> {
  const response = await fetch(`https://api.psacard.com/publicapi/cert/GetByCertNumber/${encodeURIComponent(cert)}`, {
    headers: { Authorization: `bearer ${token}` },
  })
  if (response.status === 404) return null
  if (!response.ok) return null
  const data = (await response.json()) as { PSACert?: Record<string, string | number | null>; IsValidRequest?: boolean }
  if (!data.PSACert) return null
  return mapPsaCert(cert, data.PSACert)
}

async function fetchPage(grader: CertGrader, cert: string): Promise<CertResult | null> {
  const response = await fetch(pageUrl(grader, cert), {
    headers: { 'User-Agent': 'SlabOrRaw cert lookup', Accept: 'text/html' },
  })
  if (!response.ok) return null
  return parseCertPage(await response.text(), grader, cert)
}

async function searchFallback(grader: CertGrader, cert: string, apiKey: string, model: string): Promise<CertResult | null> {
  try {
    const result = await callGrok({
      apiKey,
      model,
      search: true,
      system: 'Look up this grading cert on the public web. Return JSON only: {"found":true,"grade":"10","year":"2024","setName":"Prizm","player":"Name","cardNumber":"1","variety":null}. If the cert does not exist, return {"found":false}.',
      text: `Grader: ${grader}\nCert: ${cert}`,
      format: {
        name: 'cert_lookup',
        schema: {
          type: 'object',
          additionalProperties: false,
          required: ['found', 'grade', 'year', 'setName', 'player', 'cardNumber', 'variety'],
          properties: {
            found: { type: 'boolean' },
            grade: { type: ['string', 'null'] },
            year: { type: 'string' },
            setName: { type: 'string' },
            player: { type: 'string' },
            cardNumber: { type: 'string' },
            variety: { type: ['string', 'null'] },
          },
        },
      },
    })
    const parsed = JSON.parse(extractJson(result.text) || '{}') as Partial<CertResult> & { found?: boolean }
    if (!parsed.found || !parsed.player) return null
    return {
      found: true,
      grader,
      certNumber: cert,
      grade: gradeNumber(parsed.grade),
      year: parsed.year || '',
      setName: parsed.setName || '',
      player: parsed.player || '',
      cardNumber: parsed.cardNumber || '',
      variety: parsed.variety ?? null,
      imageUrl: null,
      source: 'search',
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    if (message.includes('out of credits') || message.includes('console.x.ai')) throw new Error(friendlyXaiError(403, message))
    return null
  }
}

export async function lookupCert(
  input: { cert: string; grader?: string | null },
  env: { SLABORRAW_KV?: KVNamespace; PSA_API_TOKEN?: string; XAI_API_KEY?: string; RESEARCH_MODEL?: string; MODEL?: string },
): Promise<CertResult | { found: false; error: string }> {
  const cert = normalizeCert(input.cert)
  const grader = (input.grader as CertGrader | null) || detectGrader(input.cert)
  if (!cert || !grader) return { found: false, error: 'Cert not found' }
  const cacheKey = `cert:${grader}:${cert}`
  const cached = env.SLABORRAW_KV ? await env.SLABORRAW_KV.get(cacheKey) : null
  if (cached) return JSON.parse(cached) as CertResult

  let result: CertResult | null = null
  if (grader === 'PSA' && env.PSA_API_TOKEN) result = await psaApi(cert, env.PSA_API_TOKEN)
  if (!result) result = await fetchPage(grader, cert)
  if (!result && env.XAI_API_KEY) {
    result = await searchFallback(grader, cert, env.XAI_API_KEY, env.RESEARCH_MODEL || env.MODEL || 'grok-4.20-0309-non-reasoning')
  }
  if (!result) return { found: false, error: 'Cert not found' }
  if (env.SLABORRAW_KV) await env.SLABORRAW_KV.put(cacheKey, JSON.stringify(result), { expirationTtl: 60 * 60 * 24 * 365 })
  return result
}
