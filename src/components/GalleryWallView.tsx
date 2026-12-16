import { useCallback, useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ChevronLeft,
  ChevronRight,
  FileText,
  GalleryHorizontalEnd,
  Pause,
  Play,
  Presentation,
  Sparkles,
  X,
} from 'lucide-react'
import { gradeLabel, type Assignment, type Submission } from '../types'
import { formatJalaliDate, toPersianDigits } from '../utils/jalali'
import { ArtBadgePill, GalleryFrame, isImageFile } from './GalleryFrame'

export function GalleryWallView({
  featured,
  assignments,
  t,
}: {
  featured: Submission[]
  assignments: Assignment[]
  t: (k: string) => string
}) {
  const [gradeFilter, setGradeFilter] = useState<'all' | 7 | 8 | 9>('all')
  const [assignFilter, setAssignFilter] = useState<string>('all')

  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null)
  const [slideshowOpen, setSlideshowOpen] = useState(false)
  const [slideIdx, setSlideIdx] = useState(0)
  const [isPlaying, setIsPlaying] = useState(true)

  const filtered = useMemo(
    () =>
      featured
        .filter((s) => gradeFilter === 'all' || s.grade === gradeFilter)
        .filter((s) => assignFilter === 'all' || s.assignment_id === assignFilter),
    [featured, gradeFilter, assignFilter]
  )

  const wallAssignments = useMemo(() => {
    const ids = new Set(featured.map((s) => s.assignment_id).filter(Boolean))
    return assignments.filter((a) => ids.has(a.id))
  }, [featured, assignments])

  const nextSlide = useCallback(() => {
    if (filtered.length === 0) return
    setSlideIdx((prev) => (prev + 1) % filtered.length)
  }, [filtered.length])

  const prevSlide = useCallback(() => {
    if (filtered.length === 0) return
    setSlideIdx((prev) => (prev - 1 + filtered.length) % filtered.length)
  }, [filtered.length])

  // Autoplay for Classroom Slideshow
  useEffect(() => {
    if (!slideshowOpen || !isPlaying || filtered.length <= 1) return
    const timer = window.setInterval(nextSlide, 6000)
    return () => window.clearInterval(timer)
  }, [slideshowOpen, isPlaying, filtered.length, nextSlide])

  // Keyboard navigation for Lightbox and Classroom Slideshow
  useEffect(() => {
    if (lightboxIdx === null && !slideshowOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxIdx(null)
        setSlideshowOpen(false)
      } else if (e.key === 'ArrowLeft') {
        if (slideshowOpen) nextSlide()
        else if (lightboxIdx !== null && filtered.length > 0) {
          setLightboxIdx((lightboxIdx + 1) % filtered.length)
        }
      } else if (e.key === 'ArrowRight') {
        if (slideshowOpen) prevSlide()
        else if (lightboxIdx !== null && filtered.length > 0) {
          setLightboxIdx((lightboxIdx - 1 + filtered.length) % filtered.length)
        }
      } else if (e.key === ' ' && slideshowOpen) {
        e.preventDefault()
        setIsPlaying((p) => !p)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [lightboxIdx, slideshowOpen, filtered.length, nextSlide, prevSlide])

  const openSlideshow = () => {
    if (filtered.length === 0) return
    setSlideIdx(0)
    setIsPlaying(true)
    setSlideshowOpen(true)
  }

  const activeLightboxSub = lightboxIdx !== null ? filtered[lightboxIdx] : null
  const activeSlideSub = slideshowOpen ? filtered[slideIdx % Math.max(1, filtered.length)] : null

  return (
    <div className="space-y-6">
      {/* Header & Classroom Slideshow CTA */}
      <div className="studio-card p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[var(--violet)]">
            <Sparkles className="w-4 h-4" />
            <span>نمایشگاه آثار برگزیده هنرجویان</span>
          </div>
          <h2 className="text-2xl font-black m-0">{t('wall_title')}</h2>
          <p className="text-xs sm:text-sm text-[var(--muted)] m-0">{t('wall_text')}</p>
        </div>

        <button
          type="button"
          disabled={filtered.length === 0}
          onClick={openSlideshow}
          className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-[var(--violet)] text-white font-extrabold text-sm shadow-lg shadow-violet-500/25 hover:opacity-95 disabled:opacity-45 transition shrink-0"
        >
          <Presentation className="w-4 h-4" />
          <span>حالت نمایشگاه کلاسی</span>
        </button>
      </div>

      {/* Filters */}
      {featured.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 flex-wrap">
            {(['all', 7, 8, 9] as const).map((g) => (
              <button
                key={String(g)}
                type="button"
                onClick={() => setGradeFilter(g)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold border transition ${
                  gradeFilter === g
                    ? 'bg-[var(--violet)] text-white border-[var(--violet)]'
                    : 'bg-[var(--surface)] border-[var(--border-strong)] text-[var(--muted)] hover:text-[var(--text)]'
                }`}
              >
                {g === 'all' ? 'همه پایه‌ها' : `پایه ${gradeLabel(g)}`}
              </button>
            ))}
          </div>

          <select
            value={assignFilter}
            onChange={(e) => setAssignFilter(e.target.value)}
            className="sm:w-64 px-3.5 py-2 text-xs font-bold"
          >
            <option value="all">همه تکالیف منتخب</option>
            {wallAssignments.map((a) => (
              <option key={a.id} value={a.id}>
                {a.title}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Masonry Wall */}
      {filtered.length === 0 ? (
        <div className="studio-card p-10 text-center space-y-2">
          <GalleryHorizontalEnd className="w-10 h-10 mx-auto text-[var(--muted)] opacity-60" />
          <p className="font-extrabold text-sm m-0">
            {featured.length === 0
              ? 'هنوز اثری برای دیوار منتخب انتخاب نشده است. دبیر آثار برگزیده را از پنل دبیر به این دیوار اضافه می‌کند.'
              : 'با فیلتر فعلی اثری روی دیوار یافت نشد.'}
          </p>
        </div>
      ) : (
        <div className="columns-1 sm:columns-2 lg:columns-3 gap-5 space-y-5">
          {filtered.map((s, idx) => {
            const isImg = isImageFile(s.file_mime, s.file_url)
            return (
              <motion.article
                key={s.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25, delay: Math.min(idx * 0.03, 0.24) }}
                onClick={() => setLightboxIdx(idx)}
                className="break-inside-avoid studio-card p-4 space-y-3.5 cursor-pointer group hover:border-[var(--violet)]/40 transition-all"
              >
                {s.file_url && isImg ? (
                  <GalleryFrame frameStyle={s.frame_style} compact>
                    <img
                      src={s.file_url}
                      alt={s.assignment_title || s.student_name}
                      className="w-full h-auto block object-cover group-hover:scale-[1.015] transition-transform duration-300"
                      loading="lazy"
                    />
                  </GalleryFrame>
                ) : (
                  <div className="studio-surface-soft rounded-2xl p-6 flex items-center gap-3">
                    <FileText className="w-7 h-7 text-[var(--cobalt)]" />
                    <span className="text-xs font-bold truncate">{s.file_name || 'فایل اثر'}</span>
                  </div>
                )}

                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <h3 className="font-extrabold text-sm m-0">{s.student_name}</h3>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[var(--surface-soft)] border border-[var(--border)]">
                      پایه {gradeLabel(s.grade)}، کلاس {s.class_name}
                    </span>
                  </div>

                  <p className="text-xs text-[var(--muted)] m-0 flex items-center justify-between gap-2">
                    <span className="truncate font-semibold text-[var(--cobalt)]">{s.assignment_title}</span>
                    <span className="tabular-nums shrink-0">{formatJalaliDate(s.created_at)}</span>
                  </p>

                  {s.art_badges && s.art_badges.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {s.art_badges.map((b) => (
                        <ArtBadgePill key={b} badge={b} />
                      ))}
                    </div>
                  )}
                </div>
              </motion.article>
            )
          })}
        </div>
      )}

      {/* Full-Screen Lightbox (portaled to body so fixed inset-0 covers full viewport) */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {activeLightboxSub && lightboxIdx !== null && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setLightboxIdx(null)}
                className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md p-4 sm:p-8 flex flex-col justify-between"
              >
                <div className="flex items-center justify-between text-white">
                  <div className="flex items-center gap-2 text-xs sm:text-sm font-bold tabular-nums">
                    <span>
                      {toPersianDigits(lightboxIdx + 1)} از {toPersianDigits(filtered.length)}
                    </span>
                  </div>
                  <button
                    type="button"
                    aria-label="بستن"
                    onClick={() => setLightboxIdx(null)}
                    className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white grid place-items-center transition"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div
                  onClick={(e) => e.stopPropagation()}
                  className="flex-1 flex items-center justify-center gap-3 sm:gap-6 my-4 min-h-0"
                >
                  {filtered.length > 1 && (
                    <button
                      type="button"
                      aria-label="قبلی"
                      onClick={() => setLightboxIdx((lightboxIdx - 1 + filtered.length) % filtered.length)}
                      className="w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 text-white grid place-items-center shrink-0 transition"
                      title="قبلی"
                    >
                      <ChevronRight className="w-6 h-6" />
                    </button>
                  )}

                  <div className="max-w-3xl max-h-full flex flex-col items-center gap-4">
                    {isImageFile(activeLightboxSub.file_mime, activeLightboxSub.file_url) ? (
                      <GalleryFrame frameStyle={activeLightboxSub.frame_style}>
                        <img
                          src={activeLightboxSub.file_url}
                          alt={activeLightboxSub.assignment_title}
                          className="max-h-[65vh] w-auto object-contain block"
                        />
                      </GalleryFrame>
                    ) : (
                      <a
                        href={activeLightboxSub.file_url}
                        target="_blank"
                        rel="noreferrer"
                        className="px-6 py-4 rounded-2xl bg-white text-zinc-900 font-bold"
                      >
                        مشاهده فایل اثر ({activeLightboxSub.file_name})
                      </a>
                    )}

                    <div className="text-center text-white space-y-2">
                      <div className="text-lg font-black">{activeLightboxSub.student_name}</div>
                      <div className="text-xs text-zinc-300">
                        پایه {gradeLabel(activeLightboxSub.grade)}، کلاس {activeLightboxSub.class_name} —{' '}
                        {activeLightboxSub.assignment_title}
                      </div>
                      {activeLightboxSub.art_badges && activeLightboxSub.art_badges.length > 0 && (
                        <div className="flex flex-wrap justify-center gap-1.5">
                          {activeLightboxSub.art_badges.map((b) => (
                            <ArtBadgePill key={b} badge={b} />
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {filtered.length > 1 && (
                    <button
                      type="button"
                      aria-label="بعدی"
                      onClick={() => setLightboxIdx((lightboxIdx + 1) % filtered.length)}
                      className="w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 text-white grid place-items-center shrink-0 transition"
                      title="بعدی"
                    >
                      <ChevronLeft className="w-6 h-6" />
                    </button>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}

      {/* Classroom Smartboard Slideshow Mode (portaled to body for full viewport coverage) */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {slideshowOpen && activeSlideSub && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 z-50 bg-[#0b0b0e] text-white flex flex-col p-4 sm:p-8"
              >
            {/* Top Bar */}
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-violet-500/20 text-violet-300 grid place-items-center">
                  <Presentation className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-black m-0">نمایشگاه کلاسی آثار منتخب</h3>
                  <p className="text-xs text-zinc-400 m-0 tabular-nums">
                    اسلاید {toPersianDigits((slideIdx % filtered.length) + 1)} از {toPersianDigits(filtered.length)}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsPlaying((p) => !p)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/10 hover:bg-white/20 text-xs sm:text-sm font-bold transition"
                >
                  {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  <span>{isPlaying ? 'توقف خودکار' : 'پخش خودکار'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSlideshowOpen(false)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-red-500/20 hover:bg-red-500/35 text-red-200 text-xs sm:text-sm font-bold transition"
                >
                  <X className="w-4 h-4" />
                  <span>خروج</span>
                </button>
              </div>
            </div>

            {/* Slideshow Stage */}
            <div className="flex-1 flex items-center justify-center gap-4 sm:gap-8 my-4 min-h-0">
              {filtered.length > 1 && (
                <button
                  type="button"
                  onClick={prevSlide}
                  className="w-12 h-12 rounded-full bg-white/10 hover:bg-white/20 grid place-items-center shrink-0 transition"
                  title="اسلاید قبلی (کلید راست)"
                >
                  <ChevronRight className="w-7 h-7" />
                </button>
              )}

              <div className="flex-1 max-w-5xl flex flex-col items-center justify-center gap-5 min-h-0">
                <AnimatePresence mode="wait">
                  <motion.div
                    key={activeSlideSub.id}
                    initial={{ opacity: 0, scale: 0.96 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.96 }}
                    transition={{ duration: 0.45 }}
                    className="flex flex-col items-center gap-5 w-full"
                  >
                    {isImageFile(activeSlideSub.file_mime, activeSlideSub.file_url) ? (
                      <GalleryFrame frameStyle={activeSlideSub.frame_style}>
                        <img
                          src={activeSlideSub.file_url}
                          alt={activeSlideSub.assignment_title}
                          className="max-h-[62vh] w-auto object-contain block"
                        />
                      </GalleryFrame>
                    ) : (
                      <div className="p-8 rounded-2xl bg-white/10 text-center">
                        <FileText className="w-12 h-12 mx-auto mb-2" />
                        <p className="font-bold">{activeSlideSub.file_name}</p>
                      </div>
                    )}

                    <div className="text-center space-y-2">
                      <h4 className="text-2xl sm:text-3xl font-black m-0">{activeSlideSub.student_name}</h4>
                      <p className="text-sm sm:text-base text-zinc-300 m-0">
                        پایه {gradeLabel(activeSlideSub.grade)}، کلاس {activeSlideSub.class_name} —{' '}
                        <span className="text-orange-300 font-bold">{activeSlideSub.assignment_title}</span>
                      </p>
                      {activeSlideSub.art_badges && activeSlideSub.art_badges.length > 0 && (
                        <div className="flex flex-wrap justify-center gap-2 pt-1">
                          {activeSlideSub.art_badges.map((b) => (
                            <ArtBadgePill key={b} badge={b} />
                          ))}
                        </div>
                      )}
                    </div>
                  </motion.div>
                </AnimatePresence>
              </div>

              {filtered.length > 1 && (
                <button
                  type="button"
                  onClick={nextSlide}
                  className="w-12 h-12 rounded-full bg-white/10 hover:bg-white/20 grid place-items-center shrink-0 transition"
                  title="اسلاید بعدی (کلید چپ)"
                >
                  <ChevronLeft className="w-7 h-7" />
                </button>
              )}
            </div>

            {/* Bottom Progress Bar */}
            <div className="max-w-xl w-full mx-auto space-y-1.5">
              <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                {isPlaying && filtered.length > 1 && (
                  <motion.div
                    key={`${slideIdx}-${isPlaying}`}
                    initial={{ width: '0%' }}
                    animate={{ width: '100%' }}
                    transition={{ duration: 6, ease: 'linear' }}
                    className="h-full bg-gradient-to-l from-orange-400 to-violet-400"
                  />
                )}
              </div>
              <p className="text-[11px] text-center text-zinc-500 m-0">
                کلیدهای جهت‌دار برای جابه‌جایی، Space برای توقف/پخش، Esc برای خروج
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>,
          document.body
        )}
    </div>
  )
}
