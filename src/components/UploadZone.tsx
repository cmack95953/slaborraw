import { useRef, useState, type DragEvent } from 'react'
import { compressImageFile, isImageFile } from '../lib/image'

export interface PendingImage {
  id: string
  dataUrl: string
  name: string
}

interface Props {
  pairFrontBack: boolean
  onPairFrontBack: (value: boolean) => void
  pending: PendingImage[]
  onPending: (images: PendingImage[]) => void
  textOnly: string
  onTextOnly: (value: string) => void
  onQueue: () => void
  busy: boolean
}

export function UploadZone({
  pairFrontBack,
  onPairFrontBack,
  pending,
  onPending,
  textOnly,
  onTextOnly,
  onQueue,
  busy,
}: Props) {
  const fileRef = useRef<HTMLInputElement>(null)
  const cameraRef = useRef<HTMLInputElement>(null)
  const [dragOver, setDragOver] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function addFiles(files: FileList | File[]) {
    setError(null)
    const images = [...files].filter(isImageFile)
    if (!images.length) {
      setError('Drop image files only.')
      return
    }
    try {
      const compressed = await Promise.all(
        images.map(async (file) => ({
          id: crypto.randomUUID(),
          dataUrl: await compressImageFile(file),
          name: file.name,
        })),
      )
      onPending([...pending, ...compressed])
    } catch {
      setError('Could not read one of those images.')
    }
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    setDragOver(false)
    if (event.dataTransfer.files.length) void addFiles(event.dataTransfer.files)
  }

  return (
    <section className="rounded-3xl border border-slate-700/80 bg-[#1e293b] p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-white">Add cards</h2>
          <p className="mt-1 text-sm text-slate-400">
            Front and back photos, a batch of singles, or paste card details. Images are compressed on-device
            before they leave your phone.
          </p>
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-300">
          <input
            type="checkbox"
            checked={pairFrontBack}
            onChange={(event) => onPairFrontBack(event.target.checked)}
            className="size-4 accent-emerald-400"
          />
          Pair front + back
        </label>
      </div>

      <div
        onDragOver={(event) => {
          event.preventDefault()
          setDragOver(true)
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={onDrop}
        className={`mt-4 rounded-2xl border-2 border-dashed px-4 py-8 text-center transition ${
          dragOver ? 'border-emerald-400 bg-emerald-500/10' : 'border-slate-600 bg-[#0f172a]/70'
        }`}
      >
        <p className="text-sm font-medium text-slate-200">Drag and drop card photos</p>
        <p className="mt-1 text-xs text-slate-400">JPEG, PNG, or WebP · resized to 1600px</p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="rounded-xl bg-white px-4 py-2 text-sm font-semibold text-slate-950"
          >
            Upload photos
          </button>
          <button
            type="button"
            onClick={() => cameraRef.current?.click()}
            className="rounded-xl border border-slate-500 px-4 py-2 text-sm font-semibold text-white"
          >
            Camera
          </button>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(event) => {
            if (event.target.files) void addFiles(event.target.files)
            event.target.value = ''
          }}
        />
        <input
          ref={cameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          onChange={(event) => {
            if (event.target.files) void addFiles(event.target.files)
            event.target.value = ''
          }}
        />
      </div>

      {pending.length ? (
        <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-6">
          {pending.map((image) => (
            <button
              key={image.id}
              type="button"
              onClick={() => onPending(pending.filter((item) => item.id !== image.id))}
              className="group relative overflow-hidden rounded-xl border border-slate-600"
              title="Remove"
            >
              <img src={image.dataUrl} alt={image.name} className="aspect-[3/4] w-full object-cover" />
              <span className="absolute inset-x-0 bottom-0 bg-black/60 py-1 text-[10px] text-white opacity-0 group-hover:opacity-100">
                Remove
              </span>
            </button>
          ))}
        </div>
      ) : null}

      <label className="mt-4 block text-sm font-medium text-slate-200">
        Text override or paste card details
        <textarea
          value={textOnly}
          onChange={(event) => onTextOnly(event.target.value)}
          rows={3}
          placeholder="e.g. 2024 Topps Chrome Update Paul Skenes USC88 Orange /25 — or a cropped serial / card number"
          className="mt-2 w-full rounded-xl border border-slate-600 bg-[#0f172a] px-3 py-2 text-sm text-white outline-none focus:border-emerald-400"
        />
      </label>

      {error ? <p className="mt-2 text-sm text-rose-300">{error}</p> : null}

      <button
        type="button"
        disabled={busy || (!pending.length && !textOnly.trim())}
        onClick={onQueue}
        className="mt-4 w-full rounded-xl bg-emerald-500 px-4 py-3 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
      >
        {busy ? 'Working…' : 'Analyze cards'}
      </button>
    </section>
  )
}
