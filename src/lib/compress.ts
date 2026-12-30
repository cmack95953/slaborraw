import { JPEG_QUALITY, MAX_IMAGE_EDGE } from '../config'

let worker: Worker | null = null
let seq = 0
const pending = new Map<string, { resolve: (blob: Blob) => void; reject: (error: Error) => void }>()

function getWorker(): Worker | null {
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') return null
  if (!worker) {
    worker = new Worker(new URL('../workers/compress.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (event: MessageEvent<{ id: string; blob?: Blob; error?: string }>) => {
      const job = pending.get(event.data.id)
      if (!job) return
      pending.delete(event.data.id)
      if (event.data.blob) job.resolve(event.data.blob)
      else job.reject(new Error(event.data.error || 'compress failed'))
    }
  }
  return worker
}

export async function compressImage(file: Blob): Promise<Blob> {
  const active = getWorker()
  if (active) {
    const id = `c${++seq}`
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject })
      active.postMessage({ id, file })
    })
  }
  return compressOnMain(file)
}

async function compressOnMain(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, MAX_IMAGE_EDGE / Math.max(bitmap.width, bitmap.height))
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    bitmap.close()
    throw new Error('Could not compress image')
  }
  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('JPEG compression failed'))),
      'image/jpeg',
      JPEG_QUALITY,
    )
  })
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('Could not read image'))
    reader.readAsDataURL(blob)
  })
}

export async function makeThumb(source: Blob, edge = 400): Promise<Blob> {
  const bitmap = await createImageBitmap(source)
  const scale = Math.min(1, edge / Math.max(bitmap.width, bitmap.height))
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    bitmap.close()
    throw new Error('Could not make thumbnail')
  }
  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  for (const quality of [0.72, 0.58, 0.45]) {
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((next) => (next ? resolve(next) : reject(new Error('Thumbnail failed'))), 'image/jpeg', quality)
    })
    if (blob.size <= 60_000) return blob
  }
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Thumbnail failed'))), 'image/jpeg', 0.4)
  })
}

export async function hashBlob(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer()
  const digest = await crypto.subtle.digest('SHA-256', buffer)
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}
