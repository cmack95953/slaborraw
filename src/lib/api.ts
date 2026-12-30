import { API_URL, PASSCODE_HEADER } from '../config'
import type { AnalyzeRequest, CardAnalysis } from '../types'

export class ApiError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

export function isDemoQuery(): boolean {
  return new URLSearchParams(window.location.search).get('demo') === '1'
}

export async function pingApi(passcode: string): Promise<boolean> {
  try {
    const response = await fetch(`${API_URL}/health`, {
      method: 'GET',
      headers: { [PASSCODE_HEADER]: passcode },
    })
    return response.ok
  } catch {
    return false
  }
}

export async function verifyPasscode(passcode: string): Promise<'ok' | 'unauthorized' | 'unreachable'> {
  try {
    const response = await fetch(`${API_URL}/health`, {
      method: 'GET',
      headers: { [PASSCODE_HEADER]: passcode },
    })
    if (response.status === 401) return 'unauthorized'
    if (!response.ok) return 'unreachable'
    return 'ok'
  } catch {
    return 'unreachable'
  }
}

export async function analyzeCard(passcode: string, payload: AnalyzeRequest): Promise<CardAnalysis> {
  const response = await fetch(`${API_URL}/analyze`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      [PASSCODE_HEADER]: passcode,
    },
    body: JSON.stringify(payload),
  })

  if (response.status === 401) {
    throw new ApiError('Passcode rejected', 401)
  }

  const data = (await response.json().catch(() => null)) as
    | { analysis?: CardAnalysis; error?: string }
    | null

  if (!response.ok || !data?.analysis) {
    throw new ApiError(data?.error || `Analyze failed (${response.status})`, response.status)
  }

  return data.analysis
}
