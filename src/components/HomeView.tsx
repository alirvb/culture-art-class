import { useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import {
  Sparkles,
  Upload,
  Image as ImageIcon,
  GalleryHorizontalEnd,
  QrCode,
  Calendar,
  ArrowLeft,
  Palette,
} from 'lucide-react'
import { gradeLabel, type Assignment } from '../types'
import { formatJalaliDate, toPersianDigits } from '../utils/jalali'
import { DeadlineBadge } from './GalleryFrame'

export function HomeView({
  assignments,
  featuredCount,
  loading,
  t,
  onStartSubmit,
  onOpenWall,
  onOpenTrack,
}: {
  assignments: Assignment[]
  featuredCount: number
  loading: boolean
  t: (k: string) => string
  onStartSubmit: (assignment?: Assignment) => void
  onOpenWall: () => void
  onOpenTrack: () => void
}) {
  const [gradeFilter, setGradeFilter] = useState<'all' | 7 | 8 | 9>('all')

  const filteredAssignments = useMemo(
    () => assignments.filter((a) => gradeFilter === 'all' || a.grade === gradeFilter),
    [assignments, gradeFilter]
  )

  return (
    <div className="space-y-8">
      {/* Studio Hero Banner */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
        className="relative overflow-hidden rounded-[28px] border border-[var(--border)] shadow-[var(--shadow-card)] bg-[var(--surface)]"
      >
        <div className="absolute inset-0 studio-canvas-pattern opacity-80 pointer-events-none" />
        <div className="absolute -top-24 -left-24 w-72 h-72 rounded-full bg-orange-500/10 blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -right-24 w-72 h-72 rounded-full bg-violet-500/10 blur-3xl pointer-events-none" />

        <div className="relative p-6 sm:p-9 space-y-4">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[var(--coral-soft)] text-[var(--coral)] text-xs font-extrabold">
            <Sparkles className="w-3.5 h-3.5" />
            <span>کارگاه خلاقیت و گالری هنرجویان</span>
          </div>

          <h2 className="text-2xl sm:text-3xl font-black leading-tight tracking-tight m-0">
            {t('home_title')}
          </h2>

          <p className="text-sm sm:text-base text-[var(--muted)] leading-relaxed max-w-2xl m-0">
            {t('home_guide')}
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => onStartSubmit()}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-[var(--coral)] text-white font-extrabold text-sm sm:text-base shadow-lg shadow-orange-500/20 hover:opacity-95 active:scale-[0.98] transition"
            >
              <Upload className="w-4 h-4" />
              <span>{t('home_submit_button')}</span>
            </button>

            <button
              type="button"
              onClick={onOpenWall}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-[var(--surface-soft)] border border-[var(--border-strong)] font-bold text-sm sm:text-base hover:border-[var(--violet)] transition"
            >
              <GalleryHorizontalEnd className="w-4 h-4 text-[var(--violet)]" />
              <span>{t('home_wall_button')}</span>
              {featuredCount > 0 && (
                <span className="px-2 py-0.5 rounded-full text-xs bg-[var(--violet-soft)] text-[var(--violet)] tabular-nums font-extrabold">
                  {toPersianDigits(featuredCount)}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={onOpenTrack}
              className="inline-flex items-center gap-2 px-4 py-3 rounded-2xl border border-[var(--border-strong)] font-bold text-sm hover:border-[var(--cobalt)] transition"
            >
              <QrCode className="w-4 h-4 text-[var(--cobalt)]" />
              <span>پیگیری با کد</span>
            </button>
          </div>
        </div>
      </motion.section>

      {/* Active Assignments Section */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-xl font-black m-0">{t('assignments_title')}</h3>
            <p className="text-xs text-[var(--muted)] mt-1">
              تکلیف پایه خودتان را انتخاب کنید تا مستقیم وارد صفحه ارسال شوید.
            </p>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {(['all', 7, 8, 9] as const).map((g) => (
              <button
                key={String(g)}
                type="button"
                onClick={() => setGradeFilter(g)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold border transition ${
                  gradeFilter === g
                    ? 'bg-[var(--text)] text-[var(--bg)] border-transparent'
                    : 'bg-[var(--surface)] border-[var(--border-strong)] text-[var(--muted)] hover:text-[var(--text)]'
                }`}
              >
                {g === 'all' ? 'همه پایه‌ها' : `پایه ${gradeLabel(g)}`}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="studio-card p-5 h-52 animate-pulse bg-[var(--surface-soft)]" />
            ))}
          </div>
        ) : filteredAssignments.length === 0 ? (
          <div className="studio-card p-8 text-center space-y-2">
            <Palette className="w-10 h-10 mx-auto text-[var(--muted)] opacity-60" />
            <p className="font-bold text-sm">
              {assignments.length === 0
                ? 'هنوز تکلیفی ثبت نشده است. دبیر می‌تواند از پنل دبیر تکلیف جدید بسازد.'
                : 'برای این پایه هنوز تکلیفی ثبت نشده است.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredAssignments.map((a, idx) => (
              <motion.article
                key={a.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25, delay: Math.min(idx * 0.04, 0.25) }}
                className="studio-card p-5 flex flex-col justify-between gap-4 hover:border-[var(--coral)]/40 transition-colors"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <span className="px-2.5 py-1 rounded-full text-xs font-extrabold bg-[var(--cobalt-soft)] text-[var(--cobalt)]">
                      پایه {gradeLabel(a.grade)}
                    </span>
                    <DeadlineBadge deadline={a.deadline} />
                  </div>

                  {a.reference_image_url && (
                    <div className="relative h-36 rounded-2xl overflow-hidden border border-[var(--border)] bg-[var(--surface-soft)]">
                      <img
                        src={a.reference_image_url}
                        alt={`نمونه کار ${a.title}`}
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-black/65 text-white backdrop-blur-sm">
                        <ImageIcon className="w-3 h-3" />
                        <span>دارای نمونه کار دبیر</span>
                      </span>
                    </div>
                  )}

                  <div>
                    <h4 className="font-extrabold text-base leading-snug m-0">{a.title}</h4>
                    {a.description && (
                      <p className="text-xs text-[var(--muted)] mt-1.5 leading-relaxed line-clamp-3">
                        {a.description}
                      </p>
                    )}
                  </div>

                  {a.color_palette && a.color_palette.length > 0 && (
                    <div className="flex items-center gap-1.5 pt-0.5">
                      <span className="text-[11px] text-[var(--muted)]">پالت پیشنهادی:</span>
                      <div className="flex items-center gap-1">
                        {a.color_palette.slice(0, 6).map((hex, cIdx) => (
                          <span
                            key={`${hex}-${cIdx}`}
                            style={{ backgroundColor: hex }}
                            title={hex}
                            className="w-4 h-4 rounded-full border border-black/15 shadow-sm"
                          />
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-[var(--border)] flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 text-xs text-[var(--muted)] tabular-nums">
                    <Calendar className="w-3.5 h-3.5" />
                    <span>مهلت: {formatJalaliDate(a.deadline)}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => onStartSubmit(a)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--coral)] text-white text-xs font-extrabold hover:opacity-90 transition"
                  >
                    <span>ارسال این تکلیف</span>
                    <ArrowLeft className="w-3.5 h-3.5" />
                  </button>
                </div>
              </motion.article>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
