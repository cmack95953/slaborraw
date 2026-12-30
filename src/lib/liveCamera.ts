export function cameraSupported(): boolean {
  return Boolean(navigator.mediaDevices?.getUserMedia)
}

export async function openRearCamera(): Promise<MediaStream> {
  if (!cameraSupported()) throw new Error('Camera unavailable')
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1920 },
        height: { ideal: 1080 },
      },
    })
  } catch {
    return navigator.mediaDevices.getUserMedia({ audio: false, video: true })
  }
}

export function stopCamera(stream: MediaStream | null): void {
  stream?.getTracks().forEach((track) => track.stop())
}

export async function captureVideoFrame(
  video: HTMLVideoElement,
  crop?: { x: number; y: number; width: number; height: number },
): Promise<Blob> {
  const width = video.videoWidth
  const height = video.videoHeight
  if (!width || !height) throw new Error('Camera is not ready')
  const source = crop && crop.width > 8 && crop.height > 8
    ? crop
    : { x: 0, y: 0, width, height }
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(source.width))
  canvas.height = Math.max(1, Math.round(source.height))
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Could not capture frame')
  context.drawImage(video, source.x, source.y, source.width, source.height, 0, 0, canvas.width, canvas.height)
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92))
  if (!blob) throw new Error('Could not capture frame')
  return blob
}

export async function setTorch(stream: MediaStream | null, on: boolean): Promise<boolean> {
  const track = stream?.getVideoTracks()[0]
  if (!track) return false
  const capabilities = track.getCapabilities?.() as MediaTrackCapabilities & { torch?: boolean }
  if (!capabilities?.torch) return false
  await track.applyConstraints({ advanced: [{ torch: on } as MediaTrackConstraintSet] })
  return true
}

export async function setZoom(stream: MediaStream | null, zoom: number): Promise<number> {
  const track = stream?.getVideoTracks()[0]
  if (!track) return 1
  const capabilities = track.getCapabilities?.() as MediaTrackCapabilities & { zoom?: { min?: number; max?: number } }
  const max = capabilities?.zoom?.max ?? 1
  const next = Math.min(Math.max(zoom, capabilities?.zoom?.min ?? 1), max)
  if (max <= 1) return 1
  await track.applyConstraints({ advanced: [{ zoom: next } as MediaTrackConstraintSet] })
  return next
}

export function playShutterClick(): void {
  const AudioContextClass = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!AudioContextClass) return
  const context = new AudioContextClass()
  const oscillator = context.createOscillator()
  const gain = context.createGain()
  oscillator.type = 'square'
  oscillator.frequency.value = 1400
  gain.gain.setValueAtTime(0.05, context.currentTime)
  gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.07)
  oscillator.connect(gain)
  gain.connect(context.destination)
  oscillator.start()
  oscillator.stop(context.currentTime + 0.08)
  window.setTimeout(() => void context.close(), 160)
}

export async function shutterFeedback(): Promise<void> {
  playShutterClick()
  try {
    const { Haptics, ImpactStyle } = await import('@capacitor/haptics')
    await Haptics.impact({ style: ImpactStyle.Medium })
  } catch {
    navigator.vibrate?.(30)
  }
}

export function languageBadge(language: string | null | undefined): string {
  const value = (language ?? 'English').toLowerCase()
  if (value.startsWith('jp') || value.includes('japan')) return 'JP'
  if (value.startsWith('en') || value.includes('english')) return 'EN'
  return value.slice(0, 2).toUpperCase() || 'EN'
}
