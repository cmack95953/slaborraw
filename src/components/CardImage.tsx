import { useEffect, useState } from 'react'

/** Image that falls back to a neutral placeholder when the source is missing or fails to load. */
export function CardImage({
  src,
  alt = '',
  className = 'h-full w-full object-cover',
  placeholderClassName = 'flex h-full w-full items-center justify-center text-[11px] font-medium text-slate-500',
  placeholder = 'No image',
}: {
  src?: string | null
  alt?: string
  className?: string
  placeholderClassName?: string
  placeholder?: string
}) {
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    setFailed(false)
  }, [src])
  if (!src || failed) {
    return <div className={placeholderClassName} aria-label={placeholder}>{placeholder}</div>
  }
  return <img src={src} alt={alt} className={className} onError={() => setFailed(true)} />
}
