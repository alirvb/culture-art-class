import React, { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  FileText,
  ExternalLink,
  RotateCcw,
  RotateCw,
  SunMedium,
  Contrast,
  ZoomIn,
  ZoomOut,
  RefreshCw,
  Trash2,
  MapPin,
  Plus,
} from 'lucide-react'
import type { Annotation, Submission } from '../types'
import { toPersianDigits } from '../utils/jalali'
import { GalleryFrame, isImageFile } from './GalleryFrame'

function mapVisualToOriginal(uPct: number, vPct: number, rotation: number): { x: number; y: number } {
  const u = Math.max(0, Math.min(100, uPct))
  const v = Math.max(0, Math.min(100, vPct))
  if (rotation === 90) return { x: Math.round(v), y: Math.round(100 - u) }
  if (rotation === 180) return { x: Math.round(100 - u), y: Math.round(100 - v) }
  if (rotation === 270) return { x: Math.round(100 - v), y: Math.round(u) }
  return { x: Math.round(u), y: Math.round(v) }
}

function mapOriginalToVisual(x: number, y: number, rotation: number): { vx: number; vy: number } {
  if (rotation === 90) return { vx: 100 - y, vy: x }
  if (rotation === 180) return { vx: 100 - x, vy: 100 - y }
  if (rotation === 270) return { vx: y, vy: 100 - x }
  return { vx: x, vy: y }
}

export function AnnotatedArtwork({
  sub,
  editable = false,
  useFrame = true,
  onAdd,
  onRemove,
}: {
  sub: Submission
  editable?: boolean
  useFrame?: boolean
  onAdd?: (a: Annotation) => void | Promise<void>
  onRemove?: (id: string) => void | Promise<void>
}) {
  const [note, setNote] = useState('')
  const [pending, setPending] = useState<{ x: number; y: number } | null>(null)
  const [activePinId, setActivePinId] = useState<string | null>(null)

  // Teacher inspection tools (non-destructive)
  const [rotation, setRotation] = useState<number>(0)
  const [brightness, setBrightness] = useState<number>(100)
  const [contrast, setContrast] = useState<number>(100)
  const [zoom, setZoom] = useState<1 | 1.5 | 2>(1)

  const [natSize, setNatSize] = useState<{ w: number; h: number } | null>(null)
  const [stageSize, setStageSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 })
  const stageRef = useRef<HTMLDivElement>(null)

  // Reset inspection controls when switching submission
  useEffect(() => {
    setRotation(0)
    setBrightness(100)
    setContrast(100)
    setZoom(1)
    setPending(null)
    setActivePinId(null)
    setNote('')
    setNatSize(null)
  }, [sub.id, sub.file_url])

  useEffect(() => {
    const el = stageRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect
        setStageSize({ w: width, h: height })
      }
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [sub.file_url, rotation, zoom])

  const isImg = isImageFile(sub.file_mime, sub.file_url)

  if (!sub.file_url) {
    return (
      <div className="studio-surface-soft rounded-2xl p-6 text-center text-sm text-[var(--muted)]">
        فایلی برای نمایش ثبت نشده است.
      </div>
    )
  }

  if (!isImg) {
    return (
      <div className="studio-surface-soft rounded-2xl p-6 flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-[var(--cobalt-soft)] text-[var(--cobalt)] grid place-items-center">
            <FileText className="w-6 h-6" />
          </div>
          <div>
            <p className="font-bold text-sm">{sub.file_name || 'فایل PDF اثر'}</p>
            <p className="text-xs text-[var(--muted)] mt-0.5">فایل ارسالی از نوع سند/PDF است</p>
          </div>
        </div>
        <a
          href={sub.file_url}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--cobalt)] text-white text-sm font-bold hover:opacity-90 transition"
        >
          <ExternalLink className="w-4 h-4" />
          <span>مشاهده و دانلود فایل</span>
        </a>
      </div>
    )
  }

  const isOddRot = rotation === 90 || rotation === 270
  const aspectRatio = natSize
    ? isOddRot
      ? `${natSize.h} / ${natSize.w}`
      : `${natSize.w} / ${natSize.h}`
    : undefined

  const handleStageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!editable || !onAdd) {
      setActivePinId(null)
      return
    }
    const rect = e.currentTarget.getBoundingClientRect()
    const uPct = ((e.clientX - rect.left) / rect.width) * 100
    const vPct = ((e.clientY - rect.top) / rect.height) * 100
    setPending(mapVisualToOriginal(uPct, vPct, rotation))
  }

  const commitPin = async () => {
    if (!pending || !note.trim() || !onAdd) return
    await onAdd({
      id: crypto.randomUUID(),
      x: pending.x,
      y: pending.y,
      note: note.trim(),
    })
    setNote('')
    setPending(null)
  }

  const stageElement = (
    <div
      className={`${editable && zoom > 1 ? 'overflow-auto max-h-[560px] rounded-xl border border-[var(--border)]' : ''}`}
    >
      <div
        ref={stageRef}
        onClick={handleStageClick}
        style={{
          width: editable ? `${zoom * 100}%` : '100%',
          aspectRatio: editable && natSize ? aspectRatio : undefined,
        }}
        className={`relative select-none ${editable ? 'cursor-crosshair' : ''} bg-black/5 overflow-visible`}
      >
        {editable && isOddRot && stageSize.w > 0 && stageSize.h > 0 ? (
          <img
            src={sub.file_url}
            alt={sub.assignment_title || 'اثر هنری'}
            onLoad={(e) => setNatSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
            style={{
              position: 'absolute',
              left: '50%',
              top: '50%',
              width: `${stageSize.h}px`,
              height: `${stageSize.w}px`,
              maxWidth: 'none',
              transform: `translate(-50%, -50%) rotate(${rotation}deg)`,
              filter: `brightness(${brightness}%) contrast(${contrast}%)`,
            }}
            className="block object-contain pointer-events-none"
          />
        ) : (
          <img
            src={sub.file_url}
            alt={sub.assignment_title || 'اثر هنری'}
            onLoad={(e) => setNatSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
            style={{
              transform: editable ? `rotate(${rotation}deg)` : undefined,
              filter: editable ? `brightness(${brightness}%) contrast(${contrast}%)` : undefined,
            }}
            className="w-full h-auto block object-contain pointer-events-none"
          />
        )}

        {/* Existing Numbered Pins */}
        {sub.annotations.map((a, idx) => {
          const { vx, vy } = editable ? mapOriginalToVisual(a.x, a.y, rotation) : { vx: a.x, vy: a.y }
          const isActive = activePinId === a.id
          const alignClass =
            vx < 24 ? 'left-0 translate-x-0' : vx > 76 ? 'right-0 translate-x-0' : 'left-1/2 -translate-x-1/2'
          const verticalClass = vy < 24 ? 'top-full mt-2' : 'bottom-full mb-2'

          return (
            <div
              key={a.id}
              style={{ left: `${vx}%`, top: `${vy}%` }}
              className="absolute z-20"
              onClick={(e) => {
                e.stopPropagation()
                setActivePinId((prev) => (prev === a.id ? null : a.id))
              }}
              onMouseEnter={() => {
                if (!editable) setActivePinId(a.id)
              }}
              onMouseLeave={() => {
                if (!editable) setActivePinId((prev) => (prev === a.id ? null : prev))
              }}
            >
              {/* Pulsing ring */}
              <span
                className="pin-pulse-ring absolute w-7 h-7 rounded-full bg-[var(--coral)] pointer-events-none"
                style={{ left: 0, top: 0 }}
              />
              <button
                type="button"
                aria-label={`یادداشت ${idx + 1}: ${a.note}`}
                style={{ transform: 'translate(-50%, -50%)' }}
                className={`relative w-7 h-7 rounded-full font-extrabold text-xs tabular-nums grid place-items-center border-2 border-white shadow-lg transition-transform hover:scale-110 ${
                  isActive
                    ? 'bg-[var(--violet)] text-white scale-110'
                    : 'bg-[var(--coral)] text-white'
                }`}
              >
                {toPersianDigits(idx + 1)}
              </button>

              <AnimatePresence>
                {isActive && (
                  <motion.div
                    initial={{ opacity: 0, y: 4, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 4, scale: 0.96 }}
                    transition={{ duration: 0.16 }}
                    onClick={(e) => e.stopPropagation()}
                    className={`absolute ${alignClass} ${verticalClass} z-30 w-56 sm:w-64 p-3 rounded-xl bg-[var(--surface)] text-[var(--text)] border border-[var(--border-strong)] shadow-xl text-xs leading-relaxed`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="font-bold text-[var(--coral)]">
                        یادداشت شماره {toPersianDigits(idx + 1)}
                      </span>
                      {editable && onRemove && (
                        <button
                          type="button"
                          onClick={() => {
                            onRemove(a.id)
                            setActivePinId(null)
                          }}
                          className="text-red-500 hover:bg-red-500/10 p-1 rounded-lg transition"
                          title="حذف این نشانه"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <p className="text-[var(--text)] m-0">{a.note}</p>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )
        })}

        {/* Pending Pin Target Indicator (Teacher Mode) */}
        {editable && pending && (() => {
          const { vx, vy } = mapOriginalToVisual(pending.x, pending.y, rotation)
          return (
            <div
              style={{ left: `${vx}%`, top: `${vy}%`, transform: 'translate(-50%, -50%)' }}
              className="absolute z-30 pointer-events-none"
            >
              <div className="w-8 h-8 rounded-full bg-[var(--cobalt)] text-white border-2 border-white shadow-lg grid place-items-center animate-bounce">
                <MapPin className="w-4 h-4" />
              </div>
            </div>
          )
        })()}
      </div>
    </div>
  )

  return (
    <div className="space-y-3">
      {/* Teacher Image Inspection Toolbar */}
      {editable && (
        <div className="studio-surface-soft rounded-2xl p-3 flex flex-wrap items-center gap-3 text-xs">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setRotation((r) => (r + 270) % 360)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[var(--surface)] border border-[var(--border-strong)] hover:border-[var(--coral)] font-semibold transition"
              title="چرخش ۹۰ درجه چپ"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>۹۰° چپ</span>
            </button>
            <button
              type="button"
              onClick={() => setRotation((r) => (r + 90) % 360)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[var(--surface)] border border-[var(--border-strong)] hover:border-[var(--coral)] font-semibold transition"
              title="چرخش ۹۰ درجه راست"
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span>۹۰° راست</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5 bg-[var(--surface)] border border-[var(--border-strong)] rounded-xl px-2.5 py-1">
            <SunMedium className="w-3.5 h-3.5 text-amber-500" />
            <span className="text-[var(--muted)]">روشنایی</span>
            <input
              type="range"
              min={60}
              max={170}
              value={brightness}
              onChange={(e) => setBrightness(Number(e.target.value))}
              className="w-20 accent-orange-500 border-none p-0 h-1.5"
            />
          </div>

          <div className="flex items-center gap-1.5 bg-[var(--surface)] border border-[var(--border-strong)] rounded-xl px-2.5 py-1">
            <Contrast className="w-3.5 h-3.5 text-[var(--cobalt)]" />
            <span className="text-[var(--muted)]">کنتراست</span>
            <input
              type="range"
              min={70}
              max={170}
              value={contrast}
              onChange={(e) => setContrast(Number(e.target.value))}
              className="w-20 accent-blue-600 border-none p-0 h-1.5"
            />
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setZoom((z) => (z === 1 ? 1.5 : z === 1.5 ? 2 : 1))}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border font-bold tabular-nums transition ${
                zoom > 1
                  ? 'bg-[var(--cobalt)] text-white border-[var(--cobalt)]'
                  : 'bg-[var(--surface)] border-[var(--border-strong)]'
              }`}
            >
              {zoom > 1 ? <ZoomOut className="w-3.5 h-3.5" /> : <ZoomIn className="w-3.5 h-3.5" />}
              <span>بزرگنمایی {toPersianDigits(zoom)}×</span>
            </button>

            {(rotation !== 0 || brightness !== 100 || contrast !== 100 || zoom !== 1) && (
              <button
                type="button"
                onClick={() => {
                  setRotation(0)
                  setBrightness(100)
                  setContrast(100)
                  setZoom(1)
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[var(--surface)] border border-[var(--border-strong)] text-[var(--muted)] hover:text-[var(--text)] transition"
                title="بازنشانی نمایش"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>بازنشانی</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Artwork Stage (Framed in Student View, Clean Stage in Teacher Inspection) */}
      {useFrame && !editable ? (
        <GalleryFrame frameStyle={sub.frame_style}>{stageElement}</GalleryFrame>
      ) : (
        <div className="rounded-2xl overflow-hidden border border-[var(--border)] bg-[var(--surface-soft)]">
          {stageElement}
        </div>
      )}

      {/* Pending Pin Editor (Teacher Mode) */}
      {editable && (
        <div className="space-y-2">
          {pending ? (
            <div className="studio-surface-soft rounded-2xl p-3 flex flex-col sm:flex-row gap-2">
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    void commitPin()
                  }
                }}
                placeholder="یادداشت دقیق روی این نقطه از اثر (مثلاً: سایه‌پردازی این بخش بسیار لطیف است)..."
                className="flex-1 px-3 py-2 text-sm"
                autoFocus
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void commitPin()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--coral)] text-white text-sm font-bold hover:opacity-90 transition"
                >
                  <Plus className="w-4 h-4" />
                  <span>ثبت نشانه</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPending(null)
                    setNote('')
                  }}
                  className="px-3 py-2 rounded-xl border border-[var(--border-strong)] text-xs font-semibold"
                >
                  لغو
                </button>
              </div>
            </div>
          ) : (
            <p className="text-xs text-[var(--muted)] flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-[var(--coral)]" />
              <span>برای افزودن پین راهنما، روی هر نقطه از تصویر اثر کلیک کنید.</span>
            </p>
          )}
        </div>
      )}

      {/* Numbered Annotations Legend */}
      {sub.annotations.length > 0 && (
        <div className="studio-surface-soft rounded-2xl p-3.5 space-y-2">
          <p className="text-xs font-bold text-[var(--muted)]">
            نشانه‌ها و نکات دبیر روی اثر ({toPersianDigits(sub.annotations.length)})
          </p>
          <div className="space-y-1.5">
            {sub.annotations.map((a, idx) => (
              <div
                key={a.id}
                onClick={() => setActivePinId((prev) => (prev === a.id ? null : a.id))}
                className={`flex items-start justify-between gap-2 p-2 rounded-xl text-sm cursor-pointer transition ${
                  activePinId === a.id
                    ? 'bg-[var(--coral-soft)] border border-[var(--coral)]/30'
                    : 'bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--border-strong)]'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <span className="w-6 h-6 rounded-full bg-[var(--coral)] text-white text-xs font-extrabold grid place-items-center shrink-0 tabular-nums mt-0.5">
                    {toPersianDigits(idx + 1)}
                  </span>
                  <span className="leading-relaxed">{a.note}</span>
                </div>
                {editable && onRemove && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      void onRemove(a.id)
                    }}
                    className="text-red-500 hover:bg-red-500/10 p-1.5 rounded-lg transition shrink-0"
                    title="حذف نشانه"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
