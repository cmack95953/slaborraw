export const CARD_ASPECT = 2.5 / 3.5
export const SLAB_ASPECT = 3.1 / 5.3
export const GUIDE_WIDTH_RATIO = 0.82
export const CROP_MARGIN = 0.04

export interface GuideRect {
  x: number
  y: number
  width: number
  height: number
}

export function guideAspect(slabMode: boolean): number {
  return slabMode ? SLAB_ASPECT : CARD_ASPECT
}

export function fitGuide(viewWidth: number, viewHeight: number, slabMode: boolean): GuideRect {
  const aspect = guideAspect(slabMode)
  const top = 56
  const bottom = 60
  const availableHeight = Math.max(120, viewHeight - top - bottom)
  let width = viewWidth * GUIDE_WIDTH_RATIO
  let height = width / aspect
  if (height > availableHeight) {
    height = availableHeight
    width = height * aspect
  }
  return {
    x: (viewWidth - width) / 2,
    y: top + (availableHeight - height) / 2,
    width,
    height,
  }
}

export function coverCrop(
  videoWidth: number,
  videoHeight: number,
  viewWidth: number,
  viewHeight: number,
  guide: GuideRect,
  margin = CROP_MARGIN,
): GuideRect {
  const scale = Math.max(viewWidth / videoWidth, viewHeight / videoHeight)
  const offsetX = (viewWidth - videoWidth * scale) / 2
  const offsetY = (viewHeight - videoHeight * scale) / 2
  const padX = guide.width * margin
  const padY = guide.height * margin
  const left = (guide.x - padX - offsetX) / scale
  const top = (guide.y - padY - offsetY) / scale
  const width = (guide.width + padX * 2) / scale
  const height = (guide.height + padY * 2) / scale
  const x = Math.max(0, left)
  const y = Math.max(0, top)
  return {
    x,
    y,
    width: Math.min(videoWidth - x, width - (x - left)),
    height: Math.min(videoHeight - y, height - (y - top)),
  }
}
