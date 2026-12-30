import { useRef, useState, type ReactNode } from 'react'

export function SwipeRow({
  children,
  onDelete,
  className = '',
}: {
  children: ReactNode
  onDelete: () => void
  className?: string
}) {
  const startX = useRef<number | null>(null)
  const [dx, setDx] = useState(0)

  return (
    <div className={`relative overflow-hidden ${className}`}>
      <div className={`absolute inset-y-0 right-0 flex w-24 items-center justify-center bg-rose-500 text-sm font-semibold text-white ${dx < 0 ? 'opacity-100' : 'opacity-0'}`}>
        Delete
      </div>
      <div
        className="relative rounded-[inherit] bg-[#1e293b]"
        style={{ transform: `translateX(${dx}px)` }}
        onTouchStart={(event) => {
          startX.current = event.changedTouches[0]?.clientX ?? null
        }}
        onTouchMove={(event) => {
          const start = startX.current
          const current = event.changedTouches[0]?.clientX
          if (start == null || current == null) return
          setDx(Math.min(0, Math.max(-96, current - start)))
        }}
        onTouchEnd={() => {
          if (dx <= -72) onDelete()
          setDx(0)
          startX.current = null
        }}
      >
        {children}
      </div>
    </div>
  )
}
