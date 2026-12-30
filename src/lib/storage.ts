import {
  PASSCODE_STORAGE_KEY,
  PASSCODE_TTL_MS,
  QUEUE_STORAGE_KEY,
  SETTINGS_STORAGE_KEY,
} from '../config'
import { DEFAULT_SETTINGS } from './roi'
import type { QueueCard, RoiSettings } from '../types'

interface StoredPasscode {
  value: string
  expiresAt: number
}

export function loadPasscode(): string | null {
  try {
    const raw = localStorage.getItem(PASSCODE_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as StoredPasscode
    if (!parsed.value || parsed.expiresAt < Date.now()) {
      localStorage.removeItem(PASSCODE_STORAGE_KEY)
      return null
    }
    return parsed.value
  } catch {
    return null
  }
}

export function savePasscode(value: string): void {
  const payload: StoredPasscode = {
    value,
    expiresAt: Date.now() + PASSCODE_TTL_MS,
  }
  localStorage.setItem(PASSCODE_STORAGE_KEY, JSON.stringify(payload))
}

export function clearPasscode(): void {
  localStorage.removeItem(PASSCODE_STORAGE_KEY)
}

export function loadSettings(): RoiSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY)
    if (!raw) return { ...DEFAULT_SETTINGS }
    const parsed = JSON.parse(raw) as Partial<RoiSettings>
    return {
      gradingFee: numberOr(parsed.gradingFee, DEFAULT_SETTINGS.gradingFee),
      shippingBuffer: numberOr(parsed.shippingBuffer, DEFAULT_SETTINGS.shippingBuffer),
      sellingFeePct: numberOr(parsed.sellingFeePct, DEFAULT_SETTINGS.sellingFeePct),
    }
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

export function saveSettings(settings: RoiSettings): void {
  localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings))
}

export function loadQueue(): QueueCard[] {
  try {
    const raw = localStorage.getItem(QUEUE_STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as QueueCard[]
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function saveQueue(queue: QueueCard[]): void {
  const slim = queue.map((card) => ({
    ...card,
    images: card.images.map((img) => (img.length > 400_000 ? '' : img)),
  }))
  try {
    localStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(slim))
  } catch {
    localStorage.setItem(
      QUEUE_STORAGE_KEY,
      JSON.stringify(slim.map((card) => ({ ...card, images: [] }))),
    )
  }
}

function numberOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}
