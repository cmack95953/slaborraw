export function CardPhoto({ src, alt = '' }: { src?: string; alt?: string }) {
  if (!src) return null
  return <img src={src} alt={alt} className="h-full w-full object-cover" />
}

export function scannedPhoto(images: string[] | undefined, stockImage?: boolean): string | undefined {
  const src = images?.[0]
  if (!src) return undefined
  if (stockImage && (src.startsWith('blob:') || src.startsWith('data:') || src.startsWith('capacitor:') || src.startsWith('file:'))) return src
  return src
}
