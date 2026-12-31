/** True when the image is the user's own scan (camera/library), which must never be replaced by a stock image. */
export function isScanPhoto(src: string | undefined | null): boolean {
  if (!src) return false
  return src.startsWith('blob:') || src.startsWith('data:') || src.startsWith('capacitor:') || src.startsWith('file:') || src.startsWith('filesystem:')
}

export function hasScanPhoto(images: string[] | undefined): boolean {
  return Boolean(images?.some((src) => isScanPhoto(src)))
}

/** A card may receive a stock image only when it has no photo of its own. */
export function canUseStockImage(card: { images?: string[]; stockImage?: boolean }): boolean {
  if (hasScanPhoto(card.images)) return false
  return !card.images?.length || Boolean(card.stockImage)
}
